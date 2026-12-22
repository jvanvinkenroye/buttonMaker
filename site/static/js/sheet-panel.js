// The A4 sheet list: designs in any size with a quantity each, kept in the browser.
// With entries, the PDF button prints the list; without, the current design.

import { exportSheetList, exportSheetPdf, previewDataUrl, renderPrintPng } from "./export.js";
import { formatNumber, t } from "./i18n.js";
import { planSheets, sheetLayout } from "./sheet.js";

const $ = (id) => document.getElementById(id);

export class SheetPanel {
  constructor(editor, storage, sizeByKey) {
    this.editor = editor;
    this.storage = storage;
    this.sizeByKey = sizeByKey;
    this.entries = [];
    this.qtyTouched = false;

    $("sheet-add").addEventListener("click", () => this.addCurrent());
    $("sheet-clear").addEventListener("click", () => this.setEntries([]));
    $("sheet-qty").addEventListener("input", () => (this.qtyTouched = true));
  }

  async load() {
    const saved = (await this.storage?.loadSheet().catch(() => [])) ?? [];
    // Entries of sizes that no longer exist are dropped.
    this.entries = saved.filter((e) => this.sizeByKey[e.size]);
    this.render();
  }

  // A full page of the current size is the default quantity, until the user types one.
  syncDefaultQty() {
    if (this.qtyTouched) return;
    $("sheet-qty").value = String(sheetLayout(this.editor.size.paper_mm).length);
  }

  async addCurrent() {
    const qty = Math.max(1, Math.min(999, Math.round(Number($("sheet-qty").value) || 1)));
    const entry = {
      id: crypto.randomUUID(),
      size: this.editor.size.key,
      qty,
      png: await renderPrintPng(this.editor),
      thumb: previewDataUrl(this.editor, 96),
    };
    await this.setEntries([...this.entries, entry]);
  }

  async setEntries(entries) {
    this.entries = entries;
    this.render();
    await this.storage?.saveSheet(entries).catch((err) => {
      console.warn("Could not save the sheet list in this browser", err);
    });
  }

  plan() {
    return planSheets(
      this.entries.map((e) => ({
        paper_mm: this.sizeByKey[e.size].paper_mm,
        qty: e.qty,
        image: e.id,
      })),
    );
  }

  // Text for #sheet-info: the list if there is one, otherwise the current design.
  info() {
    if (!this.entries.length) {
      return t("sheet_info", { n: sheetLayout(this.editor.size.paper_mm).length });
    }
    const pages = this.plan();
    const n = pages.reduce((sum, p) => sum + p.placements.length, 0);
    return pages.length === 1
      ? t("sheet_info", { n })
      : t("sheet_summary", { n, pages: pages.length });
  }

  render() {
    const items = this.entries.map((entry, index) => {
      const li = document.createElement("li");
      li.dataset.id = entry.id;

      const img = document.createElement("img");
      img.src = entry.thumb;
      img.alt = "";

      const label = document.createElement("span");
      label.textContent = t("size_label", { mm: formatNumber(Number(entry.size)) });

      const qty = document.createElement("input");
      qty.type = "number";
      qty.min = "1";
      qty.max = "999";
      qty.value = String(entry.qty);
      qty.setAttribute("aria-label", t("sheet_qty"));
      qty.addEventListener("change", () => {
        const value = Math.max(1, Math.min(999, Math.round(Number(qty.value) || 1)));
        const next = [...this.entries];
        next[index] = { ...entry, qty: value };
        this.setEntries(next);
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost";
      remove.textContent = "\u00d7";
      remove.title = t("sheet_remove");
      remove.setAttribute("aria-label", t("sheet_remove"));
      remove.addEventListener("click", () => {
        this.setEntries(this.entries.filter((e) => e.id !== entry.id));
      });

      li.append(img, label, qty, remove);
      return li;
    });
    $("sheet-list").replaceChildren(...items);
    $("sheet-clear").hidden = !this.entries.length;
    $("sheet-info").textContent = this.info();
  }

  async exportPdf() {
    if (!this.entries.length) {
      await exportSheetPdf(this.editor);
      return;
    }
    await exportSheetList(
      this.entries.map((e) => ({ size: this.sizeByKey[e.size], qty: e.qty, png: e.png })),
    );
  }
}
