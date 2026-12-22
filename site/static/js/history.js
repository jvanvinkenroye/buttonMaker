// Undo/redo over serialised document snapshots (small JSON strings; images by id).

export class History {
  constructor(limit = 50) {
    this.limit = limit;
    this.entries = [];
    this.index = -1;
  }

  get current() {
    return this.entries[this.index];
  }

  get canUndo() {
    return this.index > 0;
  }

  get canRedo() {
    return this.index < this.entries.length - 1;
  }

  // Records a new state; identical snapshots are ignored, and any redo branch is dropped.
  push(snapshot) {
    if (snapshot === this.current) return false;
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push(snapshot);
    if (this.entries.length > this.limit) this.entries.shift();
    this.index = this.entries.length - 1;
    return true;
  }

  // Replaces the current entry, e.g. with the re-serialised state after a restore.
  replace(snapshot) {
    if (this.index < 0) return this.push(snapshot);
    this.entries[this.index] = snapshot;
    return true;
  }

  undo() {
    if (!this.canUndo) return null;
    this.index -= 1;
    return this.current;
  }

  redo() {
    if (!this.canRedo) return null;
    this.index += 1;
    return this.current;
  }
}
