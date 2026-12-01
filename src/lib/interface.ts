import { mountEditor } from "./editor";
import { initialItems, renderItem, type Item } from "./scene";

const editor = mountEditor();
type EditorState = ReturnType<typeof editor.getState>;
const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const buttons = (selector: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>(selector));
const canvas = document.querySelector<SVGSVGElement>("#canvas")!;
const toolbar = buttons("button[data-tool]");
const styleButtons = buttons("[data-style]");
const menuButtons = buttons("[data-menu]");
const layerButtons = buttons(".order-buttons button");
const lockButton = byId<HTMLButtonElement>("selection-lock");
const lockLabel = lockButton.querySelector("span")!;
const lockIcon = lockButton.querySelector('[data-lock-icon="lock"]')!;
const unlockIcon = lockButton.querySelector('[data-lock-icon="unlock"]')!;
const contextMenu = byId("canvas-menu");
const contextTrigger = byId<HTMLButtonElement>("context-trigger");
const contextAppearance = byId("context-appearance");
const contextDisclosures = buttons("#canvas-menu [data-context-expand]");
const contextActions = buttons("#canvas-menu [data-context-action]");
const contextLock = contextMenu.querySelector('[data-context-action="toggle-lock"]')!;
const colors = document.querySelectorAll<HTMLInputElement>("[data-color]");
const opacity = byId<HTMLInputElement>("opacity");
const opacityValue = byId<HTMLOutputElement>("opacity-value");
const rounding = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-roundness]"))
  .map((input) => ({
    input,
    group: input.closest<HTMLElement>("[data-roundness-control]")!,
    output: input.parentElement!.querySelector<HTMLOutputElement>("output")!,
  }));
const presetGroups = document.querySelectorAll<HTMLElement>("[data-stroke-presets]");
const motionControls = buttons("[data-toggle-stroke-motion]");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const motionStorageKey = "trazo-stroke-motion";
let motionOverride: boolean | undefined;
try {
  const savedMotion = localStorage.getItem(motionStorageKey);
  if (savedMotion === "on" || savedMotion === "off") motionOverride = savedMotion === "on";
} catch { /* Sigue la preferencia del sistema si el navegador restringe el almacenamiento. */ }

function syncStrokeMotion() {
  const enabled = motionOverride ?? !reducedMotion.matches;
  canvas.dataset.strokeMotion = enabled ? "on" : "off";
  for (const button of motionControls) button.setAttribute("aria-pressed", String(enabled));
}
syncStrokeMotion();
reducedMotion.addEventListener("change", syncStrokeMotion);
for (const button of motionControls) {
  button.addEventListener("click", () => {
    motionOverride = canvas.dataset.strokeMotion !== "on";
    syncStrokeMotion();
    try { localStorage.setItem(motionStorageKey, canvas.dataset.strokeMotion!); }
    catch { /* El ajuste sigue activo durante la sesión. */ }
  });
}
const toast = byId("toast");
const title = byId("doc-title");
const saved = byId("saved");
const hint = document.querySelector<HTMLElement>("#canvas-hint span")!;
const zoom = byId("zoom-value");
const undo = document.querySelector<HTMLButtonElement>(
  '[data-command="undo"]',
)!;
const redo = document.querySelector<HTMLButtonElement>(
  '[data-command="redo"]',
)!;
const dialog = byId<HTMLDialogElement>("app-dialog");
const dialogForm = byId<HTMLFormElement>("dialog-form");
const dialogTitle = byId("dialog-title");
const dialogCopy = byId("dialog-copy");
const dialogSubmit = byId<HTMLButtonElement>("dialog-submit");
const titleLabel = byId("title-label");
const titleInput = byId<HTMLInputElement>("title-input");
const shortcuts = dialog.querySelector<HTMLElement>(".shortcuts")!;
const cancelButton = dialog.querySelector<HTMLButtonElement>(
  '.dialog-actions [data-action="close-dialog"]',
)!;
const importInput = byId<HTMLInputElement>("import-file");

const hints: Record<string, string> = {
  hand: "Arrastra para recorrer el lienzo",
  rectangle: "Arrastra para dibujar un rectángulo",
  ellipse: "Arrastra para dibujar una elipse",
  diamond: "Arrastra para dibujar un rombo",
  arrow: "Arrastra desde el origen hasta la punta de la flecha",
  line: "Arrastra para trazar una línea",
  draw: "Dibuja a mano alzada en el lienzo",
  text: "Toca el lienzo para escribir",
  eraser: "Toca un elemento para borrarlo",
};

function renderPercentage(input: HTMLInputElement, output: HTMLOutputElement, percent: number) {
  input.value = String(percent);
  output.value = percent + "%";
  input.style.setProperty("--percent", output.value);
  input.setAttribute("aria-valuetext", output.value);
}

function renderState(state: EditorState) {
  title.textContent = state.title;
  document.title = state.title + " · Trazo";
  zoom.textContent = state.zoom + "%";
  undo.disabled = !state.canUndo;
  redo.disabled = !state.canRedo;
  const hasSelection = state.selectedCount > 0;
  const selectionLocked = hasSelection && state.editableCount === 0;
  for (const b of layerButtons)
    b.disabled = !state.editableCount || state.editableCount === state.count;
  lockButton.disabled = !hasSelection;
  lockLabel.textContent = selectionLocked ? "Desbloquear" : "Bloquear";
  lockButton.dataset.locked = String(selectionLocked);
  lockIcon.toggleAttribute("hidden", selectionLocked);
  unlockIcon.toggleAttribute("hidden", !selectionLocked);
  contextAppearance.hidden = !hasSelection;
  for (const button of [...contextActions, ...contextDisclosures]) {
    button.hidden = !hasSelection && Boolean(button.dataset.needs);
    if (button.dataset.needs === "layers")
      button.disabled = !state.editableCount || state.editableCount === state.count;
    if (button.dataset.needs === "editable") button.disabled = !state.editableCount;
    if (button.dataset.needs === "stroke") button.hidden = !hasSelection || !state.canSetStrokePreset;
  }
  contextLock.querySelector("span")!.textContent = selectionLocked ? "Desbloquear" : "Bloquear";
  contextLock.querySelector('[data-context-lock="lock"]')!.toggleAttribute("hidden", selectionLocked);
  contextLock.querySelector('[data-context-lock="unlock"]')!.toggleAttribute("hidden", !selectionLocked);
  for (const b of toolbar)
    b.setAttribute("aria-pressed", String(b.dataset.tool === state.tool));
  for (const b of styleButtons) {
    b.disabled = selectionLocked;
    const key = b.dataset.style as keyof EditorState["style"];
    const value =
      state.style[key] === "none" && key === "fill"
        ? "transparent"
        : state.style[key];
    b.setAttribute(
      "aria-pressed",
      String(String(value).toLowerCase() === b.dataset.value),
    );
  }
  for (const input of colors) {
    input.disabled = selectionLocked;
    const current = state.style[input.dataset.color as "fill" | "stroke"];
    if (/^#[a-f0-9]{6}$/i.test(current)) input.value = current;
  }
  opacity.disabled = selectionLocked;
  renderPercentage(opacity, opacityValue, Math.round(state.style.opacity * 100));
  for (const group of presetGroups) group.hidden = !state.canSetStrokePreset;
  for (const { input, group, output } of rounding) {
    group.hidden = !state.canSetRoundness;
    renderPercentage(input, output, Math.round(state.style.roundness));
  }
  hint.parentElement!.hidden = !hasSelection && !hints[state.tool];
  if (selectionLocked) {
    hint.textContent = state.selectedCount === 1
      ? "Elemento bloqueado"
      : `${state.selectedCount} elementos bloqueados`;
  } else if (state.selectedCount > 1) {
    hint.textContent = `${state.selectedCount} elementos seleccionados`;
  } else if (hasSelection) {
    hint.textContent = state.editsText
      ? "Haz doble clic para editar el texto"
      : "Arrastra los tiradores para cambiar el tamaño";
  } else hint.textContent = hints[state.tool] ?? "";
  if ("saved" in state) {
    const ok = Boolean(state.saved);
    saved.dataset.status = ok ? "saved" : "error";
    saved.querySelector("span")!.textContent = ok
      ? "Guardado localmente"
      : "Error al guardar";
    saved.title = ok
      ? "Guardado en este navegador"
      : "Exporta el archivo de Trazo para guardar una copia";
    saved.querySelector("svg")!.style.display = ok ? "" : "none";
  }
}

let toastTimeout = 0;
function notify(message: string) {
  clearTimeout(toastTimeout);
  toast.textContent = message;
  toast.hidden = false;
  toastTimeout = window.setTimeout(() => {
    toast.hidden = true;
  }, 4200);
}

window.addEventListener("editor:change", (event) =>
  renderState((event as CustomEvent<EditorState>).detail),
);
window.addEventListener("editor:error", (event) =>
  notify((event as CustomEvent<string>).detail),
);
renderState(editor.getState());

let openMenu: HTMLButtonElement | null = null;
let contextAnchor: [number, number] = [0, 0];
let pasteAnchor: [number, number] | undefined;
let contextReturn: HTMLButtonElement | SVGSVGElement = canvas;

function placeContextMenu() {
  const margin = 8;
  const { width, height } = contextMenu.getBoundingClientRect();
  const [x, y] = contextAnchor;
  contextMenu.style.left = Math.max(margin, Math.min(x, innerWidth - width - margin)) + "px";
  contextMenu.style.top = Math.max(margin, Math.min(y, innerHeight - height - margin)) + "px";
}
function closeContextMenu(restoreFocus = false) {
  if (contextMenu.hidden) return;
  contextMenu.hidden = true;
  contextTrigger.setAttribute("aria-expanded", "false");
  if (restoreFocus) contextReturn.focus({ preventScroll: true });
}
function expandContextDetail(active?: HTMLButtonElement) {
  for (const button of contextDisclosures) {
    const expanded = active === button;
    button.setAttribute("aria-expanded", String(expanded));
    byId(button.getAttribute("aria-controls")!).hidden = !expanded;
  }
}
function showContextMenu(
  anchor: [number, number],
  returnTo: HTMLButtonElement | SVGSVGElement,
  pointerTarget?: string | null,
) {
  closeMenu();
  editor.selectForContext(pointerTarget);
  contextAnchor = anchor;
  pasteAnchor = pointerTarget === undefined ? undefined : anchor;
  contextReturn = returnTo;
  expandContextDetail();
  contextMenu.hidden = false;
  contextTrigger.setAttribute("aria-expanded", "true");
  contextMenu.scrollTop = 0;
  placeContextMenu();
  contextMenu.focus({ preventScroll: true });
}
canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  const item = (event.target as Element).closest("[data-item]");
  showContextMenu([event.clientX, event.clientY], canvas, item?.getAttribute("data-item") ?? null);
});
canvas.addEventListener("keydown", (event) => {
  if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  showContextMenu([rect.left + rect.width / 2, rect.top + rect.height / 2], canvas);
});
contextTrigger.addEventListener("click", () => {
  if (!contextMenu.hidden) {
    closeContextMenu(true);
    return;
  }
  const rect = contextTrigger.getBoundingClientRect();
  showContextMenu([rect.left, rect.bottom], contextTrigger);
});
contextMenu.addEventListener("contextmenu", (event) => event.preventDefault());
for (const button of contextDisclosures) {
  button.addEventListener("click", () => {
    const expand = button.getAttribute("aria-expanded") === "false";
    expandContextDetail(expand ? button : undefined);
    placeContextMenu();
    if (expand) byId(button.getAttribute("aria-controls")!).scrollIntoView({ block: "nearest" });
  });
}
for (const button of contextActions) {
  button.addEventListener("click", () => {
    closeContextMenu(true);
    editor.command(button.dataset.contextAction!, pasteAnchor);
  });
}
window.addEventListener("resize", () => {
  if (!contextMenu.hidden) placeContextMenu();
});

function closeMenu(restoreFocus = false) {
  if (!openMenu) return;
  byId(openMenu.dataset.menu!).hidden = true;
  openMenu.setAttribute("aria-expanded", "false");
  if (restoreFocus) openMenu.focus();
  openMenu = null;
}
function showMenu(trigger: HTMLButtonElement, focusFirst = false) {
  closeMenu();
  const panel = byId(trigger.dataset.menu!);
  panel.hidden = false;
  trigger.setAttribute("aria-expanded", "true");
  openMenu = trigger;
  if (focusFirst) panel.querySelector("button")?.focus();
}
for (const trigger of menuButtons) {
  trigger.addEventListener("click", (event) => {
    if (openMenu === trigger) closeMenu();
    else showMenu(trigger, event.detail === 0);
  });
  trigger.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      showMenu(trigger, true);
    }
  });
}
function outsideMenu(target: EventTarget | null) {
  return (
    openMenu &&
    target instanceof Node &&
    !openMenu.contains(target) &&
    !byId(openMenu.dataset.menu!).contains(target)
  );
}
document.addEventListener("pointerdown", (event) => {
  if (outsideMenu(event.target)) closeMenu();
  if (event.target instanceof Node && !contextMenu.contains(event.target) && !contextTrigger.contains(event.target))
    closeContextMenu();
});
document.addEventListener("focusin", (event) => {
  if (outsideMenu(event.target)) closeMenu();
  if (event.target instanceof Node && !contextMenu.contains(event.target) && !contextTrigger.contains(event.target))
    closeContextMenu();
});
document.addEventListener("keydown", (event) => {
  const button =
    event.target instanceof Element && event.target.closest("button");
  if (button && (event.key === "Enter" || event.key === " "))
    event.stopPropagation();
  if (!contextMenu.hidden && event.target instanceof Node && contextMenu.contains(event.target)) {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      closeContextMenu(true);
    } else if (!(event.target instanceof HTMLInputElement) &&
        ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const controls = Array.from(contextMenu.querySelectorAll<HTMLElement>("button:enabled,input:enabled"))
        .filter((control) => !control.closest("[hidden]"));
      const current = controls.findIndex((control) => control === document.activeElement);
      const direction = event.key === "ArrowUp" ? -1 : 1;
      const first = current < 0 && direction === -1 ? 0 : current;
      const next = (first + direction + controls.length) % controls.length;
      const index = event.key === "Home" ? 0 : event.key === "End" ? controls.length - 1 : next;
      controls[index]?.focus();
    }
    return;
  }
  if (!openMenu || event.defaultPrevented) return;
  event.stopPropagation();
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu(true);
  } else if (!((event.target as Element)?.closest?.("input")) &&
      ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    const children = Array.from(
      byId(openMenu.dataset.menu!).querySelectorAll<HTMLButtonElement>("button:enabled"),
    );
    const i = children.indexOf(document.activeElement as HTMLButtonElement);
    let next =
      (i + (event.key === "ArrowUp" ? -1 : 1) + children.length) %
      children.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = children.length - 1;
    children[next]?.focus();
  }
});

const library: { name: string; item: Item }[] = [
  ...initialItems
    .filter((item) => item.kind === "note")
    .map((item) => ({ name: item.text!.split("\n")[0], item })),
  {
    name: "Idea central",
    item: initialItems.find((item) => item.kind === "idea")!,
  },
  {
    name: "Destello",
    item: initialItems.find((item) => item.variant === "star")!,
  },
  {
    name: "Rectángulo",
    item: {
      id: "library-box",
      kind: "rectangle",
      x: 0,
      y: 0,
      w: 116,
      h: 68,
      fill: "#e3d7fc",
      stroke: "#292832",
      strokeWidth: 2,
      opacity: 1,
    },
  },
];
const libraryGrid = byId("library-grid");
for (const { name, item } of library) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "library-card";
  button.setAttribute("aria-label", "Añadir " + name);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const margin = Math.max(item.w, item.h) * 0.12;
  svg.setAttribute(
    "viewBox",
    `${-margin} ${-margin} ${item.w + margin * 2} ${item.h + margin * 2}`,
  );
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.innerHTML = renderItem(item);
  const label = document.createElement("span");
  label.textContent = name;
  button.append(svg, label);
  button.addEventListener("click", () => {
    closeMenu();
    editor.addItem(structuredClone(item));
    canvas.focus({ preventScroll: true });
  });
  libraryGrid.append(button);
}

type DialogMode = "help" | "rename" | "new" | "restore" | "import";
const messages: Record<
  DialogMode,
  { title: string; copy: string; submit: string }
> = {
  help: { title: "Ayuda y atajos", copy: "", submit: "Entendido" },
  rename: { title: "Cambiar nombre", copy: "", submit: "Guardar" },
  new: {
    title: "Nuevo lienzo",
    copy: "Se abrirá un lienzo en blanco. Puedes recuperar el diseño actual con Deshacer.",
    submit: "Crear lienzo",
  },
  restore: {
    title: "Abrir mapa de ejemplo",
    copy: "El mapa de ideas reemplazará el diseño actual. Puedes recuperar el anterior con Deshacer.",
    submit: "Abrir ejemplo",
  },
  import: {
    title: "Abrir archivo de Trazo",
    copy: "",
    submit: "Abrir archivo",
  },
};
let mode: DialogMode = "help";
let importFile: File | undefined;
let importing = false;
dialog.setAttribute("aria-labelledby", "dialog-title");
dialogForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (importing) return;
  if (mode === "rename") {
    if (!titleInput.value.trim()) {
      titleInput.setCustomValidity("Escribe un nombre para el lienzo.");
      titleInput.reportValidity();
      return;
    }
    editor.setTitle(titleInput.value);
  } else if (mode === "new") {
    editor.command("new");
  } else if (mode === "restore") {
    editor.command("restore-example");
  } else if (mode === "import" && importFile) {
    importing = true;
    dialogSubmit.disabled = true;
    try {
      await editor.importFile(importFile);
      notify("Archivo abierto");
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "No se pudo abrir el archivo.",
      );
    } finally {
      importing = false;
      dialogSubmit.disabled = false;
    }
  }
  dialog.close();
});
dialog.addEventListener("cancel", (event) => {
  if (importing) event.preventDefault();
});
dialog.addEventListener("close", () => {
  importFile = undefined;
});
titleInput.addEventListener("input", () => titleInput.setCustomValidity(""));
function showDialog(next: DialogMode) {
  closeMenu(true);
  mode = next;
  const message = messages[next];
  dialogTitle.textContent = message.title;
  dialogCopy.textContent =
    next === "import"
      ? `«${importFile?.name}» reemplazará el diseño actual. Puedes recuperar el anterior con Deshacer.`
      : message.copy;
  dialogCopy.hidden = !dialogCopy.textContent;
  titleLabel.hidden = next !== "rename";
  shortcuts.hidden = next !== "help";
  cancelButton.hidden = next === "help";
  titleInput.required = next === "rename";
  titleInput.setCustomValidity("");
  titleInput.value = editor.getState().title;
  dialogSubmit.textContent = message.submit;
  dialog.showModal();
  if (next === "rename") {
    titleInput.focus();
    titleInput.select();
  } else if (next === "help") dialogSubmit.focus();
  else cancelButton.focus();
}
importInput.addEventListener("change", () => {
  const file = importInput.files?.[0];
  importInput.value = "";
  if (!file) return;
  importFile = file;
  showDialog("import");
});

for (const b of toolbar) {
  b.addEventListener("click", () => {
    editor.setTool(b.dataset.tool!);
    canvas.focus({ preventScroll: true });
  });
}
for (const b of styleButtons) {
  b.addEventListener("click", () =>
    editor.setStyle(b.dataset.style!, b.dataset.value!),
  );
}
for (const input of colors)
  input.addEventListener("change", () =>
    editor.setStyle(input.dataset.color!, input.value),
  );
opacity.addEventListener("input", () => renderPercentage(opacity, opacityValue, Number(opacity.value)));
opacity.addEventListener("change", () =>
  editor.setStyle("opacity", Number(opacity.value) / 100),
);
for (const { input, output } of rounding) {
  input.addEventListener("input", () => renderPercentage(input, output, Number(input.value)));
  input.addEventListener("change", () => editor.setStyle("roundness", Number(input.value)));
}
for (const b of buttons("[data-command]")) {
  b.addEventListener("click", () => {
    if (openMenu?.dataset.menu !== "inspector") closeMenu(true);
    editor.command(b.dataset.command!);
  });
}
for (const b of buttons("[data-action]")) {
  b.addEventListener("click", () => {
    switch (b.dataset.action) {
      case "close-inspector":
        closeMenu(true);
        break;
      case "close-dialog":
        if (!importing) dialog.close();
        break;
      case "import":
        closeMenu(true);
        importInput.click();
        break;
      case "help":
      case "new":
      case "restore":
      case "rename":
        showDialog(b.dataset.action);
        break;
    }
  });
}
