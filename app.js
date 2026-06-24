"use strict";

const DB_NAME = "sugar-journal-db";
const DB_VERSION = 1;

const DEFAULT_FOODS = [
  { name: "可乐", category: "drink", sugar: 35, serving: "330ml" },
  { name: "奶茶", category: "drink", sugar: 50, serving: "500ml" },
  { name: "橙汁", category: "drink", sugar: 21, serving: "250ml" },
  { name: "酸奶", category: "snack", sugar: 12, serving: "100g" },
  { name: "巧克力棒", category: "snack", sugar: 24, serving: "45g" },
  { name: "夹心饼干", category: "snack", sugar: 10, serving: "30g" },
];

const CATEGORY_LABELS = {
  drink: "饮料",
  snack: "零食",
  dessert: "甜点",
  other: "其他",
};

const state = {
  db: null,
  foods: [],
  entries: [],
  settings: {
    dailyGoal: 25,
  },
  currentDate: toDateInputValue(new Date()),
  activeView: "today",
  editingFoodId: null,
  deferredInstallPrompt: null,
};

const elements = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  collectElements();
  bindEvents();

  if (!("indexedDB" in window)) {
    showFatalError("这个浏览器不支持本地数据库。请用 Safari、Chrome 或 Edge 打开。");
    return;
  }

  state.db = await openDatabase();
  await seedInitialData();
  await loadState();
  render();
  registerServiceWorker();
}

function collectElements() {
  [
    "installButton",
    "dateInput",
    "todayLabel",
    "todayTotal",
    "goalText",
    "moodText",
    "progressFill",
    "quickForm",
    "foodSelect",
    "servingInput",
    "entryCount",
    "entryList",
    "foodForm",
    "foodNameInput",
    "foodCategoryInput",
    "foodSugarInput",
    "foodServingInput",
    "cancelEditButton",
    "foodSearchInput",
    "foodList",
    "goalForm",
    "goalInput",
    "goalPill",
    "weekAverage",
    "weekChart",
    "categoryGrid",
    "exportButton",
    "importInput",
    "resetButton",
  ].forEach((id) => {
    elements[id] = document.getElementById(id);
  });

  elements.views = {
    today: document.getElementById("view-today"),
    library: document.getElementById("view-library"),
    insights: document.getElementById("view-insights"),
  };
  elements.tabs = Array.from(document.querySelectorAll(".tab-button"));
}

function bindEvents() {
  elements.dateInput.value = state.currentDate;
  elements.dateInput.addEventListener("change", () => {
    state.currentDate = elements.dateInput.value || toDateInputValue(new Date());
    render();
  });

  elements.quickForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await addEntryFromForm();
  });

  elements.foodForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveFoodFromForm();
  });

  elements.cancelEditButton.addEventListener("click", () => {
    resetFoodForm();
  });

  elements.foodSearchInput.addEventListener("input", () => renderFoodList());

  elements.goalForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveSetting("dailyGoal", Number(elements.goalInput.value));
    await loadState();
    render();
  });

  elements.exportButton.addEventListener("click", exportData);
  elements.importInput.addEventListener("change", importData);
  elements.resetButton.addEventListener("click", resetData);

  elements.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.activeView = tab.dataset.view;
      renderView();
    });
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    elements.installButton.hidden = false;
  });

  elements.installButton.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) {
      return;
    }

    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    elements.installButton.hidden = true;
  });
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains("foods")) {
        const foodStore = db.createObjectStore("foods", { keyPath: "id" });
        foodStore.createIndex("name", "name", { unique: false });
        foodStore.createIndex("category", "category", { unique: false });
      }

      if (!db.objectStoreNames.contains("entries")) {
        const entryStore = db.createObjectStore("entries", { keyPath: "id" });
        entryStore.createIndex("date", "date", { unique: false });
        entryStore.createIndex("foodId", "foodId", { unique: false });
      }

      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function storeRequest(storeName, mode, action) {
  return new Promise((resolve, reject) => {
    const transaction = state.db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const request = action(store);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

function getAll(storeName) {
  return storeRequest(storeName, "readonly", (store) => store.getAll());
}

function getOne(storeName, key) {
  return storeRequest(storeName, "readonly", (store) => store.get(key));
}

function putOne(storeName, value) {
  return storeRequest(storeName, "readwrite", (store) => store.put(value));
}

function deleteOne(storeName, key) {
  return storeRequest(storeName, "readwrite", (store) => store.delete(key));
}

function clearStore(storeName) {
  return storeRequest(storeName, "readwrite", (store) => store.clear());
}

async function seedInitialData() {
  const seeded = await getOne("settings", "seeded");
  if (seeded) {
    return;
  }

  await Promise.all(
    DEFAULT_FOODS.map((food) =>
      putOne("foods", {
        id: createId(),
        ...food,
        sugar: Number(food.sugar),
        createdAt: new Date().toISOString(),
      }),
    ),
  );

  await putOne("settings", { key: "dailyGoal", value: 25 });
  await putOne("settings", { key: "seeded", value: true });
}

async function loadState() {
  const [foods, entries, dailyGoal] = await Promise.all([
    getAll("foods"),
    getAll("entries"),
    getOne("settings", "dailyGoal"),
  ]);

  state.foods = foods.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  state.entries = entries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  state.settings.dailyGoal = Number(dailyGoal?.value || 25);
}

function render() {
  renderView();
  renderToday();
  renderFoodSelect();
  renderFoodList();
  renderInsights();
}

function renderView() {
  Object.entries(elements.views).forEach(([view, element]) => {
    element.classList.toggle("active", view === state.activeView);
  });

  elements.tabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === state.activeView);
  });
}

function renderToday() {
  const date = state.currentDate;
  const entries = entriesForDate(date);
  const total = sum(entries.map((entry) => entry.totalSugar));
  const goal = state.settings.dailyGoal;
  const percent = goal > 0 ? Math.min((total / goal) * 100, 100) : 0;

  elements.dateInput.value = date;
  elements.todayLabel.textContent = date === toDateInputValue(new Date()) ? "今天" : formatReadableDate(date);
  elements.todayTotal.textContent = formatNumber(total);
  elements.goalText.textContent = `目标 ${formatNumber(goal)}g`;
  elements.moodText.textContent = getMoodText(total, goal);
  elements.progressFill.style.width = `${percent}%`;
  elements.entryCount.textContent = `${entries.length} 条`;

  elements.entryList.replaceChildren();

  if (entries.length === 0) {
    elements.entryList.appendChild(createEmptyState("这一天还没有记录。"));
    return;
  }

  entries.forEach((entry) => {
    const item = createListItem({
      title: entry.foodName,
      detail: `${formatNumber(entry.servings)} 份 · ${entry.serving} · ${formatNumber(entry.totalSugar)}g 糖`,
      actions: [
        {
          label: "删除记录",
          icon: "icon-trash",
          className: "delete-action",
          onClick: async () => {
            await deleteOne("entries", entry.id);
            await loadState();
            render();
          },
        },
      ],
    });
    elements.entryList.appendChild(item);
  });
}

function renderFoodSelect() {
  elements.foodSelect.replaceChildren();

  state.foods.forEach((food) => {
    const option = document.createElement("option");
    option.value = food.id;
    option.textContent = `${food.name} · ${formatNumber(food.sugar)}g / ${food.serving}`;
    elements.foodSelect.appendChild(option);
  });
}

function renderFoodList() {
  const query = elements.foodSearchInput.value.trim().toLowerCase();
  const foods = state.foods.filter((food) => {
    return food.name.toLowerCase().includes(query) || getCategoryLabel(food.category).includes(query);
  });

  elements.foodList.replaceChildren();

  if (foods.length === 0) {
    elements.foodList.appendChild(createEmptyState("没有找到食品，可以在上面添加。"));
    return;
  }

  foods.forEach((food) => {
    const item = createListItem({
      title: food.name,
      detail: `${getCategoryLabel(food.category)} · ${formatNumber(food.sugar)}g 糖 / ${food.serving}`,
      actions: [
        {
          label: "记录",
          icon: "icon-plus",
          onClick: async () => {
            await addEntry(food.id, 1);
            await loadState();
            state.activeView = "today";
            render();
          },
        },
        {
          label: "编辑",
          icon: "icon-edit",
          onClick: () => startEditFood(food),
        },
        {
          label: "删除",
          icon: "icon-trash",
          className: "delete-action",
          onClick: async () => deleteFood(food),
        },
      ],
    });
    elements.foodList.appendChild(item);
  });
}

function renderInsights() {
  const goal = state.settings.dailyGoal;
  elements.goalInput.value = goal;
  elements.goalPill.textContent = `${formatNumber(goal)}g`;

  const dates = getRecentDates(state.currentDate, 7);
  const totals = dates.map((date) => sum(entriesForDate(date).map((entry) => entry.totalSugar)));
  const max = Math.max(goal, ...totals, 1);
  const average = sum(totals) / totals.length;

  elements.weekAverage.textContent = `平均 ${formatNumber(average)}g`;
  elements.weekChart.replaceChildren();

  dates.forEach((date, index) => {
    const total = totals[index];
    const item = document.createElement("div");
    item.className = "bar-item";
    item.title = `${formatReadableDate(date)} ${formatNumber(total)}g`;

    const track = document.createElement("div");
    track.className = "bar-track";

    const fill = document.createElement("span");
    fill.className = "bar-fill";
    fill.classList.toggle("over-goal", total > goal);
    fill.style.height = `${Math.max((total / max) * 100, total > 0 ? 6 : 0)}%`;

    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = `${formatWeekday(date)}\n${formatNumber(total)}g`;

    track.appendChild(fill);
    item.append(track, label);
    elements.weekChart.appendChild(item);
  });

  renderCategoryGrid();
}

function renderCategoryGrid() {
  const entries = entriesForDate(state.currentDate);
  const totals = Object.keys(CATEGORY_LABELS).map((category) => {
    const categoryTotal = sum(
      entries.filter((entry) => entry.category === category).map((entry) => entry.totalSugar),
    );
    return { category, total: categoryTotal };
  });
  const dayTotal = sum(totals.map((item) => item.total));

  elements.categoryGrid.replaceChildren();

  totals.forEach(({ category, total }) => {
    const tile = document.createElement("div");
    tile.className = "category-tile";

    const title = document.createElement("strong");
    title.textContent = getCategoryLabel(category);

    const percent = dayTotal > 0 ? Math.round((total / dayTotal) * 100) : 0;
    const detail = document.createElement("span");
    detail.textContent = `${formatNumber(total)}g · ${percent}%`;

    tile.append(title, detail);
    elements.categoryGrid.appendChild(tile);
  });
}

async function addEntryFromForm() {
  const foodId = elements.foodSelect.value;
  const servings = Number(elements.servingInput.value);

  if (!foodId || !Number.isFinite(servings) || servings <= 0) {
    return;
  }

  await addEntry(foodId, servings);
  elements.servingInput.value = "1";
  await loadState();
  render();
}

async function addEntry(foodId, servings) {
  const food = state.foods.find((item) => item.id === foodId);
  if (!food) {
    return;
  }

  const entry = {
    id: createId(),
    date: state.currentDate,
    foodId: food.id,
    foodName: food.name,
    category: food.category,
    serving: food.serving,
    sugarPerServing: Number(food.sugar),
    servings: Number(servings),
    totalSugar: roundSugar(Number(food.sugar) * Number(servings)),
    createdAt: new Date().toISOString(),
  };

  await putOne("entries", entry);
}

async function saveFoodFromForm() {
  const name = elements.foodNameInput.value.trim();
  const category = elements.foodCategoryInput.value;
  const sugar = Number(elements.foodSugarInput.value);
  const serving = elements.foodServingInput.value.trim();

  if (!name || !serving || !Number.isFinite(sugar) || sugar < 0) {
    return;
  }

  const existing = state.editingFoodId
    ? state.foods.find((food) => food.id === state.editingFoodId)
    : null;

  await putOne("foods", {
    id: existing?.id || createId(),
    name,
    category,
    sugar: roundSugar(sugar),
    serving,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  resetFoodForm();
  await loadState();
  render();
}

function startEditFood(food) {
  state.editingFoodId = food.id;
  elements.foodNameInput.value = food.name;
  elements.foodCategoryInput.value = food.category;
  elements.foodSugarInput.value = food.sugar;
  elements.foodServingInput.value = food.serving;
  elements.cancelEditButton.hidden = false;
  document.getElementById("food-form-title").textContent = "编辑食品";
  elements.foodNameInput.focus();
}

function resetFoodForm() {
  state.editingFoodId = null;
  elements.foodForm.reset();
  elements.foodCategoryInput.value = "drink";
  elements.cancelEditButton.hidden = true;
  document.getElementById("food-form-title").textContent = "添加食品";
}

async function deleteFood(food) {
  const relatedCount = state.entries.filter((entry) => entry.foodId === food.id).length;
  const message = relatedCount
    ? `删除“${food.name}”？已经记录过的 ${relatedCount} 条历史不会消失。`
    : `删除“${food.name}”？`;

  if (!window.confirm(message)) {
    return;
  }

  await deleteOne("foods", food.id);
  await loadState();
  render();
}

async function saveSetting(key, value) {
  if (!Number.isFinite(value) || value <= 0) {
    return;
  }

  await putOne("settings", { key, value });
}

function exportData() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    foods: state.foods,
    entries: state.entries,
    settings: state.settings,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `sugar-journal-${state.currentDate}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function importData(event) {
  const [file] = event.target.files;
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const payload = JSON.parse(text);

    if (!Array.isArray(payload.foods) || !Array.isArray(payload.entries)) {
      throw new Error("Invalid data file");
    }

    await clearStore("foods");
    await clearStore("entries");
    await Promise.all(payload.foods.map((food) => putOne("foods", normalizeFood(food))));
    await Promise.all(payload.entries.map((entry) => putOne("entries", normalizeEntry(entry))));

    if (payload.settings?.dailyGoal) {
      await saveSetting("dailyGoal", Number(payload.settings.dailyGoal));
    }

    await putOne("settings", { key: "seeded", value: true });
    await loadState();
    render();
  } catch (error) {
    window.alert("导入失败，请确认文件是这个应用导出的 JSON。");
  } finally {
    event.target.value = "";
  }
}

async function resetData() {
  if (!window.confirm("确定清空所有食品和记录？这个操作不能撤销。")) {
    return;
  }

  await clearStore("foods");
  await clearStore("entries");
  await clearStore("settings");
  await seedInitialData();
  await loadState();
  resetFoodForm();
  render();
}

function normalizeFood(food) {
  return {
    id: String(food.id || createId()),
    name: String(food.name || "未命名"),
    category: CATEGORY_LABELS[food.category] ? food.category : "other",
    sugar: roundSugar(Number(food.sugar || 0)),
    serving: String(food.serving || "1 份"),
    createdAt: food.createdAt || new Date().toISOString(),
    updatedAt: food.updatedAt || new Date().toISOString(),
  };
}

function normalizeEntry(entry) {
  return {
    id: String(entry.id || createId()),
    date: isDateInputValue(entry.date) ? entry.date : toDateInputValue(new Date()),
    foodId: String(entry.foodId || ""),
    foodName: String(entry.foodName || "未命名"),
    category: CATEGORY_LABELS[entry.category] ? entry.category : "other",
    serving: String(entry.serving || "1 份"),
    sugarPerServing: roundSugar(Number(entry.sugarPerServing || 0)),
    servings: roundSugar(Number(entry.servings || 1)),
    totalSugar: roundSugar(Number(entry.totalSugar || 0)),
    createdAt: entry.createdAt || new Date().toISOString(),
  };
}

function entriesForDate(date) {
  return state.entries.filter((entry) => entry.date === date);
}

function createListItem({ title, detail, actions }) {
  const item = document.createElement("article");
  item.className = "list-item";

  const main = document.createElement("div");
  main.className = "item-main";

  const titleElement = document.createElement("strong");
  titleElement.textContent = title;

  const detailElement = document.createElement("span");
  detailElement.textContent = detail;

  main.append(titleElement, detailElement);

  const actionGroup = document.createElement("div");
  actionGroup.className = "item-actions";

  actions.forEach((action) => {
    const button = document.createElement("button");
    button.type = "button";
    button.title = action.label;
    button.setAttribute("aria-label", action.label);
    button.className = action.className || "";
    button.innerHTML = `<svg aria-hidden="true"><use href="#${action.icon}"></use></svg>`;
    button.addEventListener("click", action.onClick);
    actionGroup.appendChild(button);
  });

  item.append(main, actionGroup);
  return item;
}

function createEmptyState(text) {
  const template = document.getElementById("emptyStateTemplate");
  const fragment = template.content.cloneNode(true);
  fragment.querySelector("p").textContent = text;
  return fragment;
}

function getMoodText(total, goal) {
  if (total === 0) {
    return "还没有记录，先加一杯喝过的东西吧。";
  }

  if (total <= goal * 0.5) {
    return "今天还很轻，节奏不错。";
  }

  if (total <= goal) {
    return "接近目标了，后面可以留意一下。";
  }

  return "已经超过目标，后面可以选低糖或无糖。";
}

function getCategoryLabel(category) {
  return CATEGORY_LABELS[category] || CATEGORY_LABELS.other;
}

function getRecentDates(anchorDate, count) {
  const start = parseDateInputValue(anchorDate);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() - (count - 1 - index));
    return toDateInputValue(date);
  });
}

function parseDateInputValue(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isDateInputValue(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatReadableDate(value) {
  const date = parseDateInputValue(value);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

function formatWeekday(value) {
  return new Intl.DateTimeFormat("zh-CN", { weekday: "short" }).format(parseDateInputValue(value));
}

function formatNumber(value) {
  return Number(value).toLocaleString("zh-CN", {
    maximumFractionDigits: 1,
  });
}

function sum(values) {
  return values.reduce((total, value) => total + Number(value || 0), 0);
}

function roundSugar(value) {
  return Math.round(Number(value || 0) * 10) / 10;
}

function createId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

function showFatalError(message) {
  document.body.innerHTML = `<main class="app-shell"><section class="empty-state"><p>${message}</p></section></main>`;
}
