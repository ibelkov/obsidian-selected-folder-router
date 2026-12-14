import { App, TAbstractFile, TFile, TFolder } from "obsidian";

export type RegisterCleanup = (cleanup: () => void) => void;

export type RegisterDomEvent = (
  el: HTMLElement | Window | Document,
  type: string,
  handler: (evt: unknown) => void,
  options?: boolean | AddEventListenerOptions,
) => void;

// Отслеживает «выделенную папку» в проводнике: последнюю кликнутую
// папку. Клик по файлу выделяет содержащую его папку — так Ctrl+N
// после клика по заметке кладёт новую рядом с ней.
export class FolderSelector {
  private app: App;
  private registerCleanup: RegisterCleanup;
  private registerDomEvent: RegisterDomEvent;
  private selected: TFolder | null = null;

  constructor(
    app: App,
    registerCleanup: RegisterCleanup,
    registerDomEvent: RegisterDomEvent,
  ) {
    this.app = app;
    this.registerCleanup = registerCleanup;
    this.registerDomEvent = registerDomEvent;
  }

  start(): void {
    // capture: чтобы поймать клик до дефолтной обработки проводником
    this.registerDomEvent(
      document,
      "click",
      (evt: unknown) => {
        const e = evt as MouseEvent;
        const target = e.target as HTMLElement | null;
        const el = target?.closest(".tree-item-self") as HTMLElement | null;
        if (!el) return;

        const path = el.getAttribute("data-path");
        if (path === null) return;

        const item: TAbstractFile | null =
          this.app.vault.getAbstractFileByPath(path);

        if (item instanceof TFolder) {
          // path "" — корень хранилища; main.ts сам отфильтрует его
          this.selected = item;
        } else if (item instanceof TFile && item.parent) {
          this.selected = item.parent;
        }
      },
      { capture: true },
    );

    // На всякий случай снимаем выделение при закрытии вью проводника,
    // чтобы «выделенная» папка не пережила визуальное состояние.
    this.registerCleanup(() => {
      this.selected = null;
    });
  }

  getSelectedFolder(): TFolder | null {
    return this.selected;
  }
}
