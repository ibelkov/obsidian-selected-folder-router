import { Notice, Plugin, TAbstractFile, TFolder } from "obsidian";
import { FolderSelector } from "./src/folder-selector";
import { FolderPickerModal } from "./src/folder-picker";
import {
  DEFAULT_SETTINGS,
  SelectedFolderRouterSettings,
  SelectedFolderRouterSettingTab,
} from "./src/settings";

// Внутренние API, которые мы патчим. В typings они не объявлены,
// поэтому описываем точечно.
type FileManagerWithInternals = {
  getNewFileParent?: (sourcePath: string) => TFolder;
  createNewMarkdownFile?: (
    location: TFolder,
    filename?: string,
  ) => Promise<TFileLike>;
};

// TFile не импортируем как значение — нам нужен только тип для createNewMarkdownFile
type TFileLike = import("obsidian").TFile;

type VaultWithInternals = {
  createFolder?: (path: string) => Promise<TFolder>;
};

// TFolder может нести stat в рантайме, но typings объявляют его только
// для TFile — а у некоторых экземпляров папок stat вообще отсутствует.
type StatHolder = { stat?: { ctime: number } };

// Внутренний API вью file-explorer: имена методов меняются между
// версиями. Подтверждено: startRenameFile в современных версиях.
type FileExplorerViewLike = {
  startRenameFile?: (f: TAbstractFile) => void;
  startRenameView?: (f: TAbstractFile) => void;
  startRename?: (f: TAbstractFile) => void;
};

export default class SelectedFolderRouterPlugin extends Plugin {
  settings!: SelectedFolderRouterSettings;
  private folderSelector!: FolderSelector;

  // Время загрузки плагина — fallback для отсечения стартового
  // сканирования хранилища, когда у папки нет stat.
  private loadTimeMs = Date.now();

  // --- роутинг заметок (getNewFileParent) ---
  private originalGetNewFileParent: ((sourcePath: string) => TFolder) | null = null;
  private patchedGetNewFileParent: ((sourcePath: string) => TFolder) | null = null;

  // --- роутинг папок (vault.createFolder) ---
  private originalCreateFolder: ((path: string) => Promise<TFolder>) | null = null;
  private patchedCreateFolder: ((path: string) => Promise<TFolder>) | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

        // Контракт из старого рабочего плагина: селектор сам регистрирует
    // свои слушатели через register/registerDomEvent плагина.
    // registerDomEvent типизирован keyof-строками, поэтому приводим
    // к строковому типу через стрелочную обёртку — сырая ссылка на
    // метод потеряла бы this и упала на this.register внутри.
    const registerDomEventAny = (
      el: HTMLElement | Window | Document,
      type: string,
      handler: (evt: unknown) => void,
      options?: boolean | AddEventListenerOptions,
    ) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.registerDomEvent(el as any, type as any, handler as any, options);
    };

    this.folderSelector = new FolderSelector(
      this.app,
      (cleanup: () => void) => this.register(cleanup),
      (el, type, handler) => registerDomEventAny(el, type, handler),
    );
    this.folderSelector.start();

    this.installNewFileParentPatch();
    this.installCreateFolderPatch();
    this.installRenameOnDoubleClick();

    this.addCommand({
      id: "pick-target-folder",
      name: "Pick target folder",
      callback: () => this.openFolderPicker(),
    });

    this.addCommand({
      id: "clear-target-folder",
      name: "Clear target folder",
      callback: async () => {
        this.settings.fixedTargetFolder = "";
        await this.saveSettings();
        new Notice("Selected Folder Router: target folder cleared.");
      },
    });

    this.addCommand({
      id: "new-note-in-target",
      name: "New note in target folder",
      callback: () => void this.createNoteInTarget(),
    });

    // Страховка: если проводник создал папку в обход vault.createFolder
    // (например, через createAbstractFile), переносим её в целевую папку.
    this.registerEvent(
      this.app.vault.on("create", (file) => {
        if (!(file instanceof TFolder)) return;

        // stat у папок может отсутствовать (стартовое сканирование) —
        // обязательно защищаемся, здесь раньше падало ctime.
        const stat = (file as unknown as StatHolder).stat;
        if (stat) {
          if (Date.now() - stat.ctime > 5000) return;
        } else {
          if (Date.now() - this.loadTimeMs < 5000) return;
        }

        this.handleNewFolder(file);
      }),
    );

    this.addSettingTab(new SelectedFolderRouterSettingTab(this.app, this));
  }

  onunload(): void {
    this.restoreNewFileParentPatch();
    this.restoreCreateFolderPatch();
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

    // ------------------------------------------------------------------
  // Целевая папка
  // ------------------------------------------------------------------

  // Приоритет: фиксированный оверрайд из настроек → выделенная папка
  // в проводнике → null (вызывающий код решает, что делать дальше).
  private resolveTargetFolder(): TFolder | null {
    const fixed = this.settings.fixedTargetFolder;
    if (fixed) {
      const f = this.app.vault.getAbstractFileByPath(fixed);
      if (f instanceof TFolder) return f;
    }

    const selected = this.folderSelector.getSelectedFolder();
    if (
      selected &&
      selected.path !== "" &&
      selected !== this.app.vault.getRoot()
    ) {
      return selected;
    }
    return null;
  }

  private openFolderPicker(): void {
    new FolderPickerModal(this.app, async (folder) => {
      this.settings.fixedTargetFolder = folder.path;
      await this.saveSettings();
      new Notice(
        folder.path === ""
          ? "Selected Folder Router: target set to vault root."
          : `Selected Folder Router: target set to «${folder.path}».`,
      );
    }).open();
  }

  // ------------------------------------------------------------------
  // Промпт переименования
  // ------------------------------------------------------------------

  // Открывает встроенное поле переименования для элемента в проводнике.
  // startRenameFile подтверждён в современных версиях Obsidian; два
  // оставшихся имени — fallback для старых версий.
  private triggerRename(item: TAbstractFile): void {
    const leaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
    if (!leaf) return;
    const view = leaf.view as FileExplorerViewLike;

    if (typeof view.startRenameFile === "function") {
      view.startRenameFile(item);
      return;
    }
    if (typeof view.startRenameView === "function") {
      view.startRenameView(item);
      return;
    }
    if (typeof view.startRename === "function") {
      view.startRename(item);
      return;
    }

    console.warn(
      "[selected-folder-router] no inline rename method found on file-explorer view.",
    );
  }

  // Двойной клик по элементу проводника (файл или папка) открывает
  // переименование. Фаза capture + preventDefault глушат дефолтное
  // поведение двойного клика (например, повторное открытие заметки).
  private installRenameOnDoubleClick(): void {
    this.registerDomEvent(
      document,
      "dblclick",
      (evt: MouseEvent) => {
        if (!this.settings.renameOnDoubleClick) return;
        const target = evt.target as HTMLElement | null;
        const el = target?.closest(".tree-item-self") as HTMLElement | null;
        if (!el) return;

        const path = el.getAttribute("data-path");
        if (!path) return;
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!file) return;

        evt.preventDefault();
        evt.stopPropagation();
        this.triggerRename(file);
      },
      { capture: true },
    );
  }

  // ------------------------------------------------------------------
  // Роутинг папок: перенос корневых папок в целевую (кнопка «Новая
  // папка» на тулбаре). «Новая папка» из контекстного меню на вложенной
  // папке передаёт путь со «/» и уже попадает куда нужно — её не трогаем.
  // ------------------------------------------------------------------

  private handleNewFolder(folder: TFolder): void {
    if (!this.settings.routeNewFoldersToSelectedFolder) return;
    const root = this.app.vault.getRoot();
    if (folder.parent !== root) return; // уже создана в нужном месте
    const selected = this.resolveTargetFolder();
    if (!selected) return;

    // Страховка на случай обхода vault.createFolder: переносим только
    // что созданную корневую папку в целевую, затем открываем промпт.
    const target = this.uniqueFolderName(selected, folder.name);
    this.app.fileManager
      .renameFile(folder, `${selected.path}/${target}`)
      .then(() => {
        window.setTimeout(() => this.triggerRename(folder), 100);
      })
      .catch((e) =>
        console.error("[selected-folder-router] folder move failed:", e),
      );
  }

    // ------------------------------------------------------------------
  // Патч vault.createFolder: корневое создание папок уходит в целевую
  // ------------------------------------------------------------------

  private installCreateFolderPatch(): void {
    const vault = this.app.vault as unknown as VaultWithInternals;
    const original = vault.createFolder;
    if (typeof original !== "function") {
      console.warn(
        "[selected-folder-router] vault.createFolder not available; folder routing disabled (the create-event fallback still works).",
      );
      return;
    }
    this.originalCreateFolder = original.bind(vault);
    const self = this;
    this.patchedCreateFolder = function (path: string): Promise<TFolder> {
      if (!self.settings.routeNewFoldersToSelectedFolder) {
        return self.originalCreateFolder!(path);
      }
      const selected = self.resolveTargetFolder();
      const isRootLevel = !path.includes("/");
      if (selected && isRootLevel) {
        return self.createFolderInSelected(selected, path);
      }
      return self.originalCreateFolder!(path);
    };
    vault.createFolder = this.patchedCreateFolder;
  }

  private restoreCreateFolderPatch(): void {
    const vault = this.app.vault as unknown as VaultWithInternals;
    if (
      this.originalCreateFolder &&
      this.patchedCreateFolder &&
      vault.createFolder === this.patchedCreateFolder
    ) {
      vault.createFolder = this.originalCreateFolder;
    }
    this.originalCreateFolder = null;
    this.patchedCreateFolder = null;
  }

  // Проводник заранее вычисляет имена «Untitled folder», «Untitled
  // folder 1», … по числу детей КОРНЯ, поэтому предложенное имя может
  // уже существовать в целевой папке. Генерируем уникальное сами.
  private async createFolderInSelected(
    folder: TFolder,
    suggestedName: string,
  ): Promise<TFolder> {
    const name = this.uniqueFolderName(folder, suggestedName);
    const created = await this.originalCreateFolder!.call(
      this.app.vault,
      `${folder.path}/${name}`,
    );
    // Даём проводнику мгновение отрисовать новый элемент, прежде чем
    // открывать на нём промпт переименования.
    window.setTimeout(() => this.triggerRename(created), 100);
    return created;
  }

  private uniqueFolderName(folder: TFolder, base: string): string {
    const exists = (name: string) => {
      const path = folder.path === "" ? name : `${folder.path}/${name}`;
      return !!this.app.vault.getAbstractFileByPath(path);
    };
    if (!exists(base)) return base;
    let i = 1;
    while (exists(`${base} ${i}`)) i++;
    return `${base} ${i}`;
  }

  // ------------------------------------------------------------------
  // Роутинг заметок: Ctrl+N / кнопка «Новая заметка» попадают в целевую
  // ------------------------------------------------------------------

  private installNewFileParentPatch(): void {
    const fm = this.app.fileManager as unknown as FileManagerWithInternals;
    const original = fm.getNewFileParent;
    if (typeof original !== "function") {
      console.warn(
        "[selected-folder-router] app.fileManager.getNewFileParent not available; Ctrl+N override disabled (the explicit command still works).",
      );
      return;
    }
    this.originalGetNewFileParent = original.bind(fm);
    const self = this;
    this.patchedGetNewFileParent = function (sourcePath: string): TFolder {
      if (!self.settings.routeNewNotesToSelectedFolder) {
        return self.originalGetNewFileParent!(sourcePath);
      }
      const target = self.resolveTargetFolder();
      if (target) return target;
      return self.originalGetNewFileParent!(sourcePath);
    };
    fm.getNewFileParent = this.patchedGetNewFileParent;
  }

  private restoreNewFileParentPatch(): void {
    const fm = this.app.fileManager as unknown as FileManagerWithInternals;
    if (
      this.originalGetNewFileParent &&
      this.patchedGetNewFileParent &&
      fm.getNewFileParent === this.patchedGetNewFileParent
    ) {
      fm.getNewFileParent = this.originalGetNewFileParent;
    }
    this.originalGetNewFileParent = null;
    this.patchedGetNewFileParent = null;
  }

  private async createNoteInTarget(): Promise<void> {
    const fm = this.app.fileManager as unknown as FileManagerWithInternals;
    const create = fm.createNewMarkdownFile;
    if (typeof create !== "function") {
      console.warn("[selected-folder-router] createNewMarkdownFile not available.");
      return;
    }

    const target = this.resolveTargetFolder();
    const folder =
      target ??
      (this.originalGetNewFileParent
        ? this.originalGetNewFileParent("")
        : this.app.vault.getRoot());

    if (!target) {
      new Notice(
        "Selected Folder Router: no target folder — note created in the default location.",
      );
    }

    const file = await create.call(fm, folder, undefined);
    await this.app.workspace.getLeaf(false).openFile(file);
  }
}
