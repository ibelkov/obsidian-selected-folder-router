import { App, PluginSettingTab, Setting } from "obsidian";
import SelectedFolderRouterPlugin from "../main";
import { FolderPickerModal } from "./folder-picker";

export interface SelectedFolderRouterSettings {
  fixedTargetFolder: string;
  routeNewNotesToSelectedFolder: boolean;
  routeNewFoldersToSelectedFolder: boolean;
  renameOnDoubleClick: boolean;
}

export const DEFAULT_SETTINGS: SelectedFolderRouterSettings = {
  fixedTargetFolder: "",
  routeNewNotesToSelectedFolder: true,
  routeNewFoldersToSelectedFolder: true,
  renameOnDoubleClick: false,
};

export class SelectedFolderRouterSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: SelectedFolderRouterPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Selected Folder Router — settings" });

    new Setting(containerEl)
      .setName("Target folder override")
      .setDesc(
        "Always route new notes and folders here, ignoring the file-explorer " +
          "selection. Leave empty to follow the selection.",
      )
      .addText((text) =>
        text
          .setPlaceholder("e.g. Inbox")
          .setValue(this.plugin.settings.fixedTargetFolder)
          .onChange(async (value) => {
            this.plugin.settings.fixedTargetFolder =
              value.trim().replace(/^\/+|\/+$/g, "");
            await this.plugin.saveSettings();
          }),
      )
      .addButton((b) =>
        b.setButtonText("Choose…").onClick(() => {
          new FolderPickerModal(this.app, async (folder) => {
            this.plugin.settings.fixedTargetFolder = folder.path;
            await this.plugin.saveSettings();
            this.display();
          }).open();
        }),
      )
      .addButton((b) =>
        b.setButtonText("Clear").onClick(async () => {
          this.plugin.settings.fixedTargetFolder = "";
          await this.plugin.saveSettings();
          this.display();
        }),
      );

    new Setting(containerEl)
      .setName("Route new notes to selected folder")
      .setDesc(
        "Ctrl+N and the New note button create notes in the folder selected " +
          "in the file explorer (or the target folder override).",
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.routeNewNotesToSelectedFolder)
          .onChange(async (value) => {
            this.plugin.settings.routeNewNotesToSelectedFolder = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Route new folders to selected folder")
      .setDesc(
        "The New folder button creates folders in the folder selected in the " +
          "file explorer. Right-click «New folder» on a specific folder is unaffected.",
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.routeNewFoldersToSelectedFolder)
          .onChange(async (value) => {
            this.plugin.settings.routeNewFoldersToSelectedFolder = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Rename on double click")
      .setDesc("Double-clicking a file or folder in the file explorer starts an inline rename.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.renameOnDoubleClick)
          .onChange(async (value) => {
            this.plugin.settings.renameOnDoubleClick = value;
            await this.plugin.saveSettings();
          }),
      );
  }
}
