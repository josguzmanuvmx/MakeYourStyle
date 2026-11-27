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
const colors = document.querySelectorAll<HTMLInputElement>("[data-color]");
const opacity = byId<HTMLInputElement>("opacity");
const opacityValue = byId<HTMLOutputElement>("opacity-value");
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
const grid = document.querySelector<HTMLButtonElement>(
  '[data-command="grid"]',
)!;
const inspectorButton = byId<HTMLButtonElement>("toggle-inspector");
const properties = byId("properties");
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
const narrowScreen = window.matchMedia("(max-width: 760px)");

const hints: Record<string, string> = {
  hand: "Arrastra para recorrer el lienzo",
  select: "Selecciona un elemento para editarlo",
  rectangle: "Arrastra para dibujar un rectángulo",
  ellipse: "Arrastra para dibujar una elipse",
  diamond: "Arrastra para dibujar un rombo",
  arrow: "Arrastra desde el origen hasta la punta de la flecha",
  line: "Arrastra para trazar una línea",
  draw: "Dibuja a mano alzada en el lienzo",
  text: "Toca el lienzo para escribir",
  eraser: "Toca un elemento para borrarlo",
};

function updateOpacity(percent: number) {
  opacity.value = String(percent);
  opacity.style.setProperty("--percent", percent + "%");
  opacityValue.value = percent + "%";
  opacity.setAttribute("aria-valuetext", opacityValue.value);
}

function renderState(state: EditorState) {
  title.textContent = state.title;
  document.title = state.title + " · Trazo";
  zoom.textContent = state.zoom + "%";
  undo.disabled = !state.canUndo;
  redo.disabled = !state.canRedo;
  grid.setAttribute("aria-pressed", String(state.grid));
  for (const b of layerButtons) b.disabled = !state.selected || state.count < 2;
  for (const b of toolbar)
    b.setAttribute("aria-pressed", String(b.dataset.tool === state.tool));
  for (const b of styleButtons) {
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
    const current = state.style[input.dataset.color as "fill" | "stroke"];
    if (/^#[a-f0-9]{6}$/i.test(current)) input.value = current;
  }
  updateOpacity(Math.round(state.style.opacity * 100));
  hint.textContent = state.selected
    ? state.selected.text !== undefined
      ? "Haz doble clic para editar el texto"
      : "Arrastra los tiradores para cambiar el tamaño"
    : (hints[state.tool] ?? hints.select);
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

function expandInspector(expanded: boolean) {
  properties.hidden = !expanded;
  inspectorButton.setAttribute("aria-expanded", String(expanded));
  byId("inspector").classList.toggle("collapsed", !expanded);
}
expandInspector(!narrowScreen.matches);
narrowScreen.addEventListener("change", () =>
  expandInspector(!narrowScreen.matches),
);
inspectorButton.addEventListener("click", () =>
  expandInspector(properties.hidden),
);

let openMenu: HTMLButtonElement | null = null;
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
});
document.addEventListener("focusin", (event) => {
  if (outsideMenu(event.target)) closeMenu();
});
document.addEventListener("keydown", (event) => {
  const button =
    event.target instanceof Element && event.target.closest("button");
  if (button && (event.key === "Enter" || event.key === " "))
    event.stopPropagation();
  if (!openMenu || event.defaultPrevented) return;
  event.stopPropagation();
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu(true);
  } else if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
    event.preventDefault();
    const children = Array.from(
      byId(openMenu.dataset.menu!).querySelectorAll("button"),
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
opacity.addEventListener("input", () => updateOpacity(Number(opacity.value)));
opacity.addEventListener("change", () =>
  editor.setStyle("opacity", Number(opacity.value) / 100),
);
for (const b of buttons("[data-command]")) {
  b.addEventListener("click", () => {
    closeMenu(true);
    editor.command(b.dataset.command!);
  });
}
for (const b of buttons("[data-action]")) {
  b.addEventListener("click", () => {
    switch (b.dataset.action) {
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
