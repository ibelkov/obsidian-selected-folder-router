import { App, FuzzySuggestModal, TFolder } from "obsidian";

export class FolderPickerModal extends FuzzySuggestModal<TFolder> {
  private folders: TFolder[];

  constructor(app: App, private onPick: (folder: TFolder) => void) {
    super(app);
    this.setPlaceholder("Choose a folder…");

    const folders: TFolder[] = [];
    const walk = (folder: TFolder): void => {
      folders.push(folder);
      for (const child of folder.children) {
        if (child instanceof TFolder) walk(child);
      }
    };
    walk(app.vault.getRoot());
    this.folders = folders;
  }

  getItems(): TFolder[] {
    return this.folders;
  }

  getItemText(folder: TFolder): string {
    return folder.path === "" ? "(vault root)" : folder.path;
  }

  onChooseItem(folder: TFolder): void {
    this.onPick(folder);
  }
}
