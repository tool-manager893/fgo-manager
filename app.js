"use strict";

const STORAGE_KEY = "fgo-servant-manager-v1";
const ROSTER_DATA_KEY = "fgo-servant-manager-roster-v1";
const refreshServantsButton = document.getElementById("refresh-servants-button");
const servantList = document.getElementById("servant-list");
const searchInput = document.getElementById("search");
const classFilter = document.getElementById("class-filter");
const rarityFilter = document.getElementById("rarity-filter");
const ownershipFilter = document.getElementById("ownership-filter");
const totalCount = document.getElementById("total-count");
const ownedCount = document.getElementById("owned-count");
const unownedCount = document.getElementById("unowned-count");
const resultCount = document.getElementById("result-count");
const cardViewButton = document.getElementById("card-view-button");
const listViewButton = document.getElementById("list-view-button");
const emptyMessage = document.getElementById("empty-message");
const saveStatus = document.getElementById("save-status");
const modal = document.getElementById("servant-modal");
const modalClose = document.getElementById("modal-close");
const modalArt = document.getElementById("modal-art");
const modalPlaceholder = document.getElementById("modal-art-placeholder");
const modalName = document.getElementById("modal-name");
const modalClass = document.getElementById("modal-class");
const modalRarity = document.getElementById("modal-rarity");
const modalProgress = document.getElementById("modal-progress");
const imageCache = new Map();
const faceObserver = "IntersectionObserver" in window
  ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const card = entry.target;
        faceObserver.unobserve(card);
        const img = card.querySelector(".card-face");
        const servant = img && servants.find(s => String(s.id) === img.dataset.servantId);
        if (servant) loadCardFaceNow(img, servant);
      });
    }, { rootMargin: "160px" })
  : null;

let servants = [];
let activeModalServantId = null;
let currentView = localStorage.getItem("fgo-servant-manager-view") === "list" ? "list" : "card";

function getMaxLevel(servant) {
  // 聖杯転臨の上限解放段階。100以降は聖杯1個につき+2。
  const rarity = Number(servant.rarity) === 0 ? 2 : Number(servant.rarity);
  const steps = {
    1: [60,70,75,80,85,90,92,94,96,98,100],
    2: [65,70,75,80,85,90,92,94,96,98,100],
    3: [70,75,80,85,90,92,94,96,98,100],
    4: [80,85,90,92,94,96,98,100],
    5: [90,92,94,96,98,100]
  };
  const progression = steps[rarity] || [Number(servant.maxLevel) || 90];
  const count = Math.max(0, Number(servant.grails) || 0);
  if (count < progression.length) return progression[count];
  return Math.min(120, 100 + (count - (progression.length - 1)) * 2);
}

function defaultProgress(servant, saved = {}) {
  const skills = Array.isArray(saved.skills) ? saved.skills : [1, 1, 1];
  const appendSkills = Array.isArray(saved.appendSkills) ? saved.appendSkills : [];
  return {
    ...servant,
    owned: typeof saved.owned === "boolean" ? saved.owned : false,
    level: Number.isInteger(saved.level) ? saved.level : 1,
    ascension: Number.isInteger(saved.ascension) ? saved.ascension : 0,
    grails: Number.isInteger(saved.grails) ? saved.grails : 0,
    skills: [0, 1, 2].map(i => Number.isInteger(skills[i]) ? Math.min(10, Math.max(1, skills[i])) : 1),
    appendSkills: [0, 1, 2, 3, 4].map(i => {
      const item = appendSkills[i] || {};
      return {
        unlocked: Boolean(item.unlocked),
        level: Number.isInteger(item.level) ? Math.min(10, Math.max(1, item.level)) : 1
      };
    }),
    grand: Boolean(saved.grand)
  };
}

function saveServants() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(servants));
    saveStatus.textContent = "保存済み · " + new Date().toLocaleTimeString("ja-JP");
    return true;
  } catch (error) {
    console.error(error);
    saveStatus.textContent = "保存できませんでした。ブラウザの設定を確認してください。";
    alert("データを保存できませんでした。");
    return false;
  }
}

function addField(parent, labelText, control) {
  const wrap = document.createElement("label");
  wrap.className = "progress-field";
  const label = document.createElement("span");
  label.className = "field-label";
  label.textContent = labelText;
  wrap.append(label, control);
  parent.appendChild(wrap);
  return control;
}

function numberInput(currentValue, min, max, disabled, ariaLabel, onChange) {
  const input = document.createElement("input");
  input.type = "number";
  input.min = String(min);
  input.max = String(max);
  input.step = "1";
  input.value = String(currentValue);
  input.disabled = disabled;
  input.setAttribute("aria-label", ariaLabel);
  input.addEventListener("change", () => {
    const n = Number(input.value);
    if (!Number.isInteger(n) || n < min || n > max) {
      alert(`${ariaLabel}は${min}〜${max}で入力してください。`);
      input.value = String(currentValue);
      return;
    }
    onChange(n);
  });
  return input;
}

function selectInput(value, options, disabled, ariaLabel, onChange) {
  const select = document.createElement("select");
  select.setAttribute("aria-label", ariaLabel);
  select.disabled = disabled;
  options.forEach(([v, label]) => {
    const option = document.createElement("option");
    option.value = String(v);
    option.textContent = label;
    select.appendChild(option);
  });
  select.value = String(value);
  select.addEventListener("change", () => onChange(Number(select.value)));
  return select;
}

function checkboxInput(checked, disabled, labelText, onChange) {
  const label = document.createElement("label");
  label.className = "check-field";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.disabled = disabled;
  input.addEventListener("change", () => onChange(input.checked));
  label.append(input, document.createTextNode(labelText));
  return label;
}

function updateValue(servant, key, value) {
  const old = servant[key];
  servant[key] = value;
  if (!saveServants()) servant[key] = old;
  renderServants();
}

function createClassOptions() {
  const classOrder = [
    "セイバー", "アーチャー", "ランサー", "ライダー", "キャスター",
    "アサシン", "バーサーカー", "シールダー", "ルーラー", "アヴェンジャー",
    "ムーンキャンサー", "アルターエゴ", "フォーリナー", "プリテンダー", "ビースト"
  ];
  const available = new Set(servants.map(s => s.className));
  [classFilter, materialsClassFilter].filter(Boolean).forEach((select, index) => {
    const firstLabel = index === 0 ? "すべてのクラス" : "クラス：すべて";
    select.replaceChildren(new Option(firstLabel, "all"));
    classOrder.filter(name => available.has(name)).forEach(name => {
      select.appendChild(new Option(name, name));
    });
  });
}

async function fetchServantDetail(servant) {
  const key = String(servant.id);
  if (!imageCache.has(key)) {
    imageCache.set(key, fetch(`https://api.atlasacademy.io/nice/JP/servant/${encodeURIComponent(key)}`)
      .then(response => {
        if (!response.ok) throw new Error("画像データを取得できませんでした");
        return response.json();
      }));
  }
  return imageCache.get(key);
}

function findImageUrl(value, preferredKeys = []) {
  if (!value) return "";
  if (typeof value === "string") return /^https?:\/\//i.test(value) ? value : "";
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findImageUrl(item, preferredKeys);
      if (found) return found;
    }
    return "";
  }
  if (typeof value === "object") {
    for (const key of preferredKeys) {
      if (key in value) {
        const found = findImageUrl(value[key], preferredKeys);
        if (found) return found;
      }
    }
    for (const item of Object.values(value)) {
      const found = findImageUrl(item, preferredKeys);
      if (found) return found;
    }
  }
  return "";
}

function getAscensionKey(servant) {
  // 0: 未再臨は第1段階の画像、1〜4は選択段階の画像を使う。
  return String(Math.max(1, Math.min(4, Number(servant.ascension) || 0)));
}

function getStageAssetUrl(detail, assetName, servant) {
  const key = getAscensionKey(servant);
  const assets = detail.extraAssets?.[assetName] || detail[assetName];
  const ascensionAssets = assets?.ascension;
  if (ascensionAssets) {
    // Atlas Academyの段階キーは "ascension1" 形式。
    // 数字だけのキーを返すデータ形式にも対応する。
    const exactStage = ascensionAssets[`ascension${key}`] ?? ascensionAssets[key];
    const exactUrl = findImageUrl(exactStage);
    if (exactUrl) return exactUrl;
  }
  // 段階別画像が見つからない場合だけ、汎用画像へフォールバック。
  return findImageUrl(assets);
}

function getFaceUrl(detail, servant) {
  return getStageAssetUrl(detail, "faces", servant) ||
    findImageUrl(detail.face) ||
    findImageUrl(detail.extraAssets?.face);
}

// 一覧は詳細画面と同じ再臨段階の立ち絵を使う。
// 正方形カード内で中央をトリミングするため、段階違いの顔アイコンに戻らない。
function getStatusUrl(detail, servant) {
  return getFullArtUrl(detail, servant) || getFaceUrl(detail, servant);
}

function getFullArtUrl(detail, servant) {
  return getStageAssetUrl(detail, "charaGraph", servant) ||
    findImageUrl(detail.extraAssets?.charaFigure) ||
    findImageUrl(detail.charaFigure);
}

function loadCardFaceNow(img, servant) {
  fetchServantDetail(servant).then(detail => {
    const url = getStatusUrl(detail, servant);
    if (url && img.isConnected) {
      img.src = url;
      img.hidden = false;
    }
  }).catch(error => console.warn("カード画像の取得に失敗:", servant.name, error));
}

function loadCardFace(img, servant) {
  img.dataset.servantId = String(servant.id);
  // hidden属性の画像はレイアウト上の面積が0になり、IntersectionObserverが検知できない。
  // 表示領域を持つカード側を監視して、画面近くに来た画像だけ取得する。
  const card = img.closest(".material-icon-card");
  if (faceObserver && card) faceObserver.observe(card);
  else loadCardFaceNow(img, servant);
}

function addModalLine(parent, label, value) {
  const row = document.createElement("div");
  row.className = "modal-stat-row";
  const left = document.createElement("span");
  left.textContent = label;
  const right = document.createElement("strong");
  right.textContent = value;
  row.append(left, right);
  parent.appendChild(row);
}

function resetServantProgress(servant) {
  servant.level = 1;
  servant.ascension = 0;
  servant.grails = 0;
  servant.skills = [1, 1, 1];
  servant.appendSkills = Array.from({ length: 5 }, () => ({ unlocked: false, level: 1 }));
  servant.grand = false;
}

function renderModalEditor(servant) {
  modalProgress.replaceChildren();

  const owned = checkboxInput(servant.owned, false, "所持している", value => {
    if (!value && servant.owned) {
      const accepted = window.confirm(
        `${servant.name}を未所持に変更します。\n\nレベル・再臨・聖杯・通常スキル・アペンドスキル・グランド設定を初期化します。\nこの操作は取り消せません。よろしいですか？`
      );
      if (!accepted) {
        renderModalEditor(servant);
        return;
      }
      const previous = JSON.parse(JSON.stringify(servant));
      servant.owned = false;
      resetServantProgress(servant);
      if (!saveServants()) Object.assign(servant, previous);
    } else {
      servant.owned = value;
      if (!saveServants()) servant.owned = !value;
    }
    renderModalEditor(servant);
    renderServants();
  });
  owned.classList.add("modal-owned-toggle");
  modalProgress.appendChild(owned);

  const levelRow = document.createElement("div");
  levelRow.className = "modal-edit-row";
  addField(levelRow, "現在レベル", numberInput(
    servant.level, 1, getMaxLevel(servant), !servant.owned,
    "現在レベル", value => {
      servant.level = value;
      saveServants();
      renderModalEditor(servant);
    }
  ));
  const maxText = document.createElement("p");
  maxText.className = "modal-max-level";
  maxText.textContent = `最大レベル：${getMaxLevel(servant)}`;
  levelRow.appendChild(maxText);
  modalProgress.appendChild(levelRow);

  const basics = document.createElement("div");
  basics.className = "progress-grid";
  addField(basics, "霊基再臨", selectInput(servant.ascension,
    [[0,"未再臨"],[1,"第1段階"],[2,"第2段階"],[3,"第3段階"],[4,"最終再臨"]],
    !servant.owned, "霊基再臨", value => {
      servant.ascension=value;
      saveServants();
      refreshModalImages(servant);
      renderServants();
    }));
  addField(basics, "聖杯使用数", numberInput(servant.grails,0,20,!servant.owned,
    "聖杯使用数", value => {
      servant.grails=value;
      const max=getMaxLevel(servant);
      if (servant.level>max) servant.level=max;
      saveServants();
      renderModalEditor(servant);
      renderServants();
    }));
  modalProgress.appendChild(basics);

  const skillTitle=document.createElement("h4");
  skillTitle.textContent="通常スキル";
  modalProgress.appendChild(skillTitle);
  const skills=document.createElement("div");
  skills.className="progress-grid three";
  servant.skills.forEach((level,index)=>{
    addField(skills,`スキル${index+1}`,selectInput(level,
      Array.from({length:10},(_,n)=>[n+1,String(n+1)]),!servant.owned,
      `スキル${index+1}`,value=>{
        servant.skills[index]=value; saveServants(); renderServants();
      }));
  });
  modalProgress.appendChild(skills);

  const appendTitle=document.createElement("h4");
  appendTitle.textContent="アペンドスキル";
  modalProgress.appendChild(appendTitle);
  const appendGrid=document.createElement("div");
  appendGrid.className="append-grid";
  servant.appendSkills.forEach((item,index)=>{
    const block=document.createElement("div");
    block.className="append-item";
    block.appendChild(checkboxInput(item.unlocked,!servant.owned,"解放",value=>{
      item.unlocked=value; saveServants(); renderModalEditor(servant);
    }));
    addField(block,`アペンド${index+1}`,selectInput(item.level,
      Array.from({length:10},(_,n)=>[n+1,String(n+1)]),
      !servant.owned || !item.unlocked,`アペンド${index+1}`,value=>{
        item.level=value; saveServants(); renderServants();
      }));
    appendGrid.appendChild(block);
  });
  modalProgress.appendChild(appendGrid);

  const grand=checkboxInput(servant.grand,!servant.owned,"冠位に設定",value=>{
    servant.grand=value; saveServants(); renderServants();
  });
  grand.classList.add("grand-toggle");
  modalProgress.appendChild(grand);

  const saved=document.createElement("p");
  saved.className="modal-save-note";
  saved.textContent="変更内容は自動で保存されます";
  modalProgress.appendChild(saved);
}

async function refreshModalImages(servant) {
  const requestedId = String(servant.id);
  try {
    const detail = await fetchServantDetail(servant);
    if (activeModalServantId !== requestedId || modal.hidden) return;
    const artUrl = getFullArtUrl(detail, servant);
    if (artUrl) {
      modalArt.src = artUrl;
      modalArt.hidden = false;
      modalPlaceholder.hidden = true;
    } else {
      modalArt.hidden = true;
      modalPlaceholder.hidden = false;
      modalPlaceholder.textContent = "立ち絵を取得できませんでした";
    }
  } catch (error) {
    console.warn("再臨画像の更新に失敗:", error);
  }
}

async function openServantModal(servant) {
  activeModalServantId = String(servant.id);
  modal.hidden = false;
  document.body.classList.add("modal-open");
  modalName.textContent = servant.name;
  modalClass.textContent = servant.className;
  modalRarity.textContent = "★".repeat(Math.max(0, Number(servant.rarity) || 0));
  modalArt.hidden = true;
  modalPlaceholder.hidden = false;
  modalPlaceholder.textContent = "画像を読み込み中…";
  renderModalEditor(servant);

  try {
    await refreshModalImages(servant);
  } catch (error) {
    console.error(error);
    modalPlaceholder.textContent = "画像を読み込めませんでした。通信環境を確認してください。";
  }
}

function closeServantModal() {
  modal.hidden = true;
  activeModalServantId = null;
  document.body.classList.remove("modal-open");
}

modalClose.addEventListener("click", closeServantModal);
modal.addEventListener("click", event => {
  if (event.target === modal) closeServantModal();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !modal.hidden) closeServantModal();
});

function setView(view) {
  currentView = view === "list" ? "list" : "card";
  localStorage.setItem("fgo-servant-manager-view", currentView);
  cardViewButton.classList.toggle("is-active", currentView === "card");
  listViewButton.classList.toggle("is-active", currentView === "list");
  cardViewButton.setAttribute("aria-pressed", String(currentView === "card"));
  listViewButton.setAttribute("aria-pressed", String(currentView === "list"));
  renderServants();
}

function renderServants() {
  const keyword = searchInput.value.trim().toLowerCase();
  const selectedClass = classFilter.value;
  const selectedRarity = rarityFilter.value;
  const selectedOwnership = ownershipFilter.value;
  const filtered = servants.filter(s =>
    s.name.toLowerCase().includes(keyword) &&
    (selectedClass === "all" || s.className === selectedClass) &&
    (selectedRarity === "all" || Number(s.rarity) === Number(selectedRarity)) &&
    (selectedOwnership === "all" ||
      (selectedOwnership === "owned" && s.owned) ||
      (selectedOwnership === "unowned" && !s.owned))
  );

  servantList.replaceChildren();
  servantList.classList.toggle("list-view", currentView === "list");
  filtered.forEach(servant => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "servant-card material-icon-card";
    // 冠位と聖杯の両方に該当する場合は、ゲーム内表示に合わせて冠位を優先。
    if (servant.grand) card.classList.add("is-grand");
    else if (servant.grails > 0) card.classList.add("has-grail");
    card.setAttribute("aria-label", servant.name + "の育成情報を編集");
    card.addEventListener("click", () => openServantModal(servant));

    const face = document.createElement("img");
    face.className = "card-face";
    face.alt = servant.name;
    face.loading = "lazy";
    face.hidden = true;
    const placeholder = document.createElement("span");
    placeholder.className = "icon-placeholder";
    placeholder.textContent = "画像読込中";

    const rarityStars = document.createElement("span");
    rarityStars.className = "card-rarity-stars";
    rarityStars.textContent = "★".repeat(Math.max(0, Math.min(5, Number(servant.rarity) || 0)));
    rarityStars.setAttribute("aria-label", `レアリティ${servant.rarity}`);

    const statusMark = document.createElement("span");
    statusMark.className = "card-status-mark";
    if (servant.grand) statusMark.textContent = "冠位";
    else if (servant.grails > 0) statusMark.textContent = "聖杯";
    statusMark.hidden = !statusMark.textContent;

    if (currentView === "list") {
      const info = document.createElement("span");
      info.className = "list-card-info";
      const name = document.createElement("strong");
      name.className = "list-card-name";
      name.textContent = servant.name;
      const meta = document.createElement("span");
      meta.className = "list-card-meta";
      const ownedLabel = servant.owned ? "所持" : "未所持";
      meta.textContent = `${servant.className} ・ ${"★".repeat(Math.max(0, Number(servant.rarity) || 0))} ・ ${ownedLabel} ・ 再臨${Math.max(1, Number(servant.ascension) || 0)}`;

      const skillSummary = document.createElement("span");
      skillSummary.className = "list-card-skills";
      const normalSkills = document.createElement("span");
      normalSkills.className = "list-card-skill-line";
      const normalLabel = document.createElement("strong");
      normalLabel.textContent = "通常";
      const normalValues = document.createElement("span");
      normalValues.textContent = servant.skills.map(level => ` ${level}`).join(" / ");
      normalSkills.append(normalLabel, normalValues);

      const appendSkills = document.createElement("span");
      appendSkills.className = "list-card-skill-line append-skill-line";
      const appendLabel = document.createElement("strong");
      appendLabel.textContent = "アペンド";
      const appendValues = document.createElement("span");
      appendValues.textContent = servant.appendSkills.map((item, index) =>
        ` ${index + 1}:${item.unlocked ? item.level : `🔒${item.level}`}`
      ).join(" / ");
      appendSkills.append(appendLabel, appendValues);
      skillSummary.append(normalSkills, appendSkills);

      info.append(name, meta, skillSummary);
      card.append(face, placeholder, info, rarityStars, statusMark);
    } else {
      card.append(face, placeholder, rarityStars, statusMark);
    }
    loadCardFace(face, servant);
    face.addEventListener("load", () => { placeholder.hidden = true; });
    face.addEventListener("error", () => { placeholder.textContent = "画像なし"; });

    servantList.appendChild(card);
  });

  totalCount.textContent = String(servants.length);
  ownedCount.textContent = String(servants.filter(s=>s.owned).length);
  unownedCount.textContent = String(servants.filter(s=>!s.owned).length);
  resultCount.textContent = filtered.length + "件";
  emptyMessage.hidden = filtered.length !== 0;
}

cardViewButton.addEventListener("click", () => setView("card"));
listViewButton.addEventListener("click", () => setView("list"));
searchInput.addEventListener("input",renderServants);
classFilter.addEventListener("change",renderServants);
rarityFilter.addEventListener("change",renderServants);
ownershipFilter.addEventListener("change",renderServants);

async function init() {
  try {
    const [staticResponse, storedRosterRaw] = await Promise.all([
      fetch("servants-generated.json"),
      Promise.resolve(localStorage.getItem(ROSTER_DATA_KEY))
    ]);
    if (!staticResponse.ok) throw new Error("servants-generated.jsonを読み込めませんでした");
    const staticData = await staticResponse.json();
    let baseData = staticData;
    if (storedRosterRaw) {
      try {
        const storedRoster = JSON.parse(storedRosterRaw);
        if (Array.isArray(storedRoster) && storedRoster.length) baseData = storedRoster;
      } catch (error) {
        console.warn("保存済みサーヴァント一覧を読み込めません。初期一覧を使用します。", error);
      }
    }
    const old = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    // 育成状況は必ずサーヴァントIDでのみ引き継ぐ。同名の別クラスには引き継がない。
    const byId = new Map(Array.isArray(old) ? old.map(s => [String(s.id), s]) : []);
    servants = baseData.map(s => defaultProgress(s, byId.get(String(s.id)) || {}));
    createClassOptions();
    setView(currentView);
    saveStatus.textContent = "データはこのブラウザに保存されます。";
  } catch(error) {
    console.error(error);
    saveStatus.textContent = "読み込みに失敗しました。ファイル名やJSONを確認してください。";
  }
}

async function refreshServantRoster() {
  const originalText = refreshServantsButton.textContent;
  refreshServantsButton.disabled = true;
  refreshServantsButton.textContent = "更新中…";
  saveStatus.textContent = "Atlas Academyからサーヴァント情報を取得しています…";
  try {
    const response = await fetch("https://api.atlasacademy.io/export/JP/basic_servant.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Atlas Academyからデータを取得できませんでした。");
    const source = await response.json();
    if (!Array.isArray(source)) throw new Error("取得したサーヴァントデータの形式が正しくありません。");

    const classNames = {
      saber: "セイバー", archer: "アーチャー", lancer: "ランサー", rider: "ライダー",
      caster: "キャスター", assassin: "アサシン", berserker: "バーサーカー",
      shielder: "シールダー", ruler: "ルーラー", alterEgo: "アルターエゴ",
      avenger: "アヴェンジャー", moonCancer: "ムーンキャンサー", foreigner: "フォーリナー",
      pretender: "プリテンダー", beast: "ビースト", beastEresh: "ビースト",
      unBeastOlgaMarie: "ビースト", loreGrandCaster: "グランドキャスター", grandCaster: "グランドキャスター"
    };
    const maxLevels = { 1: 60, 2: 65, 3: 70, 4: 80, 5: 90 };
    const filtered = source.filter(item => {
      const validType = item.type === "normal" || item.type === "heroine";
      const hasCollectionNo = Number(item.collectionNo) > 0;
      const flags = Array.isArray(item.flags) ? item.flags : [];
      return validType && hasCollectionNo && !flags.includes("onlyUseForNpc");
    });
    const unique = new Map();
    filtered.forEach(item => {
      const id = String(item.id);
      unique.set(id, {
        id,
        name: item.name,
        className: classNames[item.className] ?? item.className,
        rarity: Number(item.rarity),
        maxLevel: Number(item.lvMax) || maxLevels[item.rarity] || 90
      });
    });
    const latestRoster = Array.from(unique.values()).sort((a, b) => Number(a.id) - Number(b.id));
    if (!latestRoster.length) throw new Error("有効なサーヴァントが見つかりませんでした。既存データは変更していません。");

    const progressById = new Map(servants.map(item => [String(item.id), item]));
    const previousServants = servants;
    const previousRoster = localStorage.getItem(ROSTER_DATA_KEY);
    const updatedServants = latestRoster.map(base => defaultProgress(base, progressById.get(String(base.id)) || {}));

    try {
      localStorage.setItem(ROSTER_DATA_KEY, JSON.stringify(latestRoster));
      servants = updatedServants;
      if (!saveServants()) throw new Error("更新データをブラウザに保存できませんでした。");
    } catch (storageError) {
      servants = previousServants;
      if (previousRoster === null) localStorage.removeItem(ROSTER_DATA_KEY);
      else localStorage.setItem(ROSTER_DATA_KEY, previousRoster);
      throw storageError;
    }

    createClassOptions();
    renderServants();
    saveStatus.textContent = `サーヴァント情報を更新しました（${latestRoster.length}騎）。既存の育成状況は同じIDのサーヴァントのみ引き継いでいます。`;
    alert(`サーヴァント情報を更新しました！\n登録数：${latestRoster.length}騎\n新規追加：${latestRoster.filter(item => !progressById.has(String(item.id))).length}騎`);
  } catch (error) {
    console.error("サーヴァント情報の更新に失敗しました:", error);
    saveStatus.textContent = `更新に失敗しました。既存データは維持されています。${error.message ? " " + error.message : ""}`;
    alert(`サーヴァント情報を更新できませんでした。\n既存データは変更していません。\n\n${error.message || "通信状態を確認してください。"}`);
  } finally {
    refreshServantsButton.disabled = false;
    refreshServantsButton.textContent = originalText;
  }
}

init();
refreshServantsButton.addEventListener("click", () => {
  if (!window.confirm("Atlas Academyから最新のサーヴァント一覧を取得します。\n\n既存の育成状況は同じサーヴァントIDのものだけ引き継ぎます。同名の別クラスには引き継ぎません。更新しますか？")) return;
  refreshServantRoster();
});

// 素材計算データ。詳細APIのlore=trueで素材テーブルを取得する。
const MATERIAL_INVENTORY_KEY = "fgo-servant-material-inventory-v1";
const materialDetailCache = new Map();
let materialTotals = new Map();
let materialQpTotal = 0;
let materialCalculationReady = false;
let materialReadinessResults = [];

const rosterPage = document.getElementById("roster-page");
const materialsPage = document.getElementById("materials-page");
const inventoryPageButton = document.getElementById("inventory-page-button");
const rosterPageButton = document.getElementById("roster-page-button");
const requiredMaterialsTab = document.getElementById("required-materials-tab");
const inventoryMaterialsTab = document.getElementById("inventory-materials-tab");
const requiredMaterialsView = document.getElementById("required-materials-view");
const inventoryMaterialsView = document.getElementById("inventory-materials-view");
const inventoryGroups = document.getElementById("inventory-groups");
const inventorySearch = document.getElementById("inventory-search");
const inventoryStatus = document.getElementById("inventory-status");
const refreshInventoryButton = document.getElementById("refresh-inventory-button");
const calculateMaterialsButton = document.getElementById("calculate-materials-button");
const materialsClassFilter = document.getElementById("materials-class-filter");
const materialsRarityFilter = document.getElementById("materials-rarity-filter");
const includeAppendsInput = document.getElementById("include-appends");
const materialsStatus = document.getElementById("materials-status");
const materialsServantCount = document.getElementById("materials-servant-count");
const materialsQpTotal = document.getElementById("materials-qp-total");
const materialsReadinessFilter = document.getElementById("materials-readiness-filter");
const materialsReadinessList = document.getElementById("materials-readiness-list");
const materialsTableBody = document.getElementById("materials-table-body");

function readMaterialInventory() {
  try {
    const value = JSON.parse(localStorage.getItem(MATERIAL_INVENTORY_KEY) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}
let materialInventory = readMaterialInventory();
let inventoryCatalog = [];
let inventoryCatalogLoaded = false;
let inventoryCatalogLoading = false;

function saveMaterialInventory() {
  try {
    localStorage.setItem(MATERIAL_INVENTORY_KEY, JSON.stringify(materialInventory));
  } catch (error) {
    console.error("手持ち素材数を保存できませんでした:", error);
    materialsStatus.textContent = "手持ち素材を保存できませんでした。ブラウザの保存容量を確認してください。";
  }
}

function fetchMaterialDetail(servant) {
  const id = String(servant.id);
  if (!materialDetailCache.has(id)) {
    const request = fetch(`https://api.atlasacademy.io/nice/JP/servant/${encodeURIComponent(id)}?lore=true`)
      .then(response => {
        if (!response.ok) throw new Error(`API error ${response.status}`);
        return response.json();
      });
    materialDetailCache.set(id, request);
    request.catch(() => materialDetailCache.delete(id));
  }
  return materialDetailCache.get(id);
}

function addMaterialStep(totals, step, multiplier = 1) {
  if (!step || typeof step !== "object") return 0;
  const qp = Number(step.qp) || 0;
  const items = Array.isArray(step.items) ? step.items : [];
  items.forEach(entry => {
    const item = entry?.item || {};
    const id = String(item.id ?? entry.itemId ?? "");
    const amount = (Number(entry.amount) || 0) * multiplier;
    if (!id || amount <= 0) return;
    const current = totals.get(id) || {
      id,
      name: item.name || entry.name || `素材ID ${id}`,
      background: item.background || "",
      type: item.type || "",
      amount: 0
    };
    current.amount += amount;
    if (item.name) current.name = item.name;
    if (item.background) current.background = item.background;
    if (item.type) current.type = item.type;
    totals.set(id, current);
  });
  return qp * multiplier;
}

function addMaterialRange(totals, table, fromLevel, toLevel, multiplier = 1) {
  let qp = 0;
  if (!table || typeof table !== "object") return qp;
  for (let level = Math.max(1, Number(fromLevel) || 1); level < Number(toLevel); level += 1) {
    qp += addMaterialStep(totals, table[String(level)], multiplier);
  }
  return qp;
}

function addAscensionRange(totals, table, currentAscension) {
  let qp = 0;
  const start = Math.max(0, Math.min(4, Number(currentAscension) || 0));
  for (let stage = start; stage < 4; stage += 1) {
    qp += addMaterialStep(totals, table?.[String(stage)]);
  }
  return qp;
}

function addComma(value) {
  return Math.round(Number(value) || 0).toLocaleString("ja-JP");
}

function isMaterialSetAvailable(totals, qp = 0) {
  if ((Number(materialInventory.__qp__) || 0) < qp) return false;
  for (const [id, item] of totals.entries()) {
    if ((Number(materialInventory[id]) || 0) < item.amount) return false;
  }
  return true;
}

function mergeMaterialMaps(target, source) {
  source.forEach((item, id) => {
    const current = target.get(id) || { ...item, amount: 0 };
    current.amount += item.amount;
    target.set(id, current);
  });
}

async function calculateMaterials() {
  const selectedClass = materialsClassFilter.value;
  const selectedRarity = materialsRarityFilter.value;
  const readinessMode = materialsReadinessFilter.value;
  const ownedServants = servants.filter(servant =>
    servant.owned &&
    (selectedClass === "all" || servant.className === selectedClass) &&
    (selectedRarity === "all" || Number(servant.rarity) === Number(selectedRarity))
  );

  if (!ownedServants.length) {
    materialTotals = new Map();
    materialQpTotal = 0;
    materialReadinessResults = [];
    materialCalculationReady = true;
    renderMaterialsTable();
    renderMaterialReadinessList();
    materialsServantCount.textContent = "0騎";
    materialsQpTotal.textContent = "0";
    materialsStatus.textContent = "所持設定になっているサーヴァントがいません。";
    return;
  }

  calculateMaterialsButton.disabled = true;
  materialTotals = new Map();
  materialQpTotal = 0;
  materialReadinessResults = [];
  let completed = 0;
  let failed = 0;
  const includeAllAppends = includeAppendsInput.checked;
  const evaluated = [];

  // 同時アクセスを4件に制限し、Atlas Academy APIへの負荷を抑える。
  for (let index = 0; index < ownedServants.length; index += 4) {
    const batch = ownedServants.slice(index, index + 4);
    const results = await Promise.allSettled(batch.map(async servant => {
      const detail = await fetchMaterialDetail(servant);
      const normalMaterials = new Map();
      let normalQp = 0;
      servant.skills.forEach(level => {
        normalQp += addMaterialRange(normalMaterials, detail.skillMaterials, level, 10);
      });

      const appendMaterials = new Map();
      let appendQp = 0;
      const appendList = includeAllAppends
        ? servant.appendSkills
        : servant.appendSkills.filter(item => item.unlocked);
      appendList.forEach(item => {
        appendQp += addMaterialRange(appendMaterials, detail.appendSkillMaterials, item.level, 10);
      });

      // すでに全スキルがLv.10のカテゴリは「育成可能」候補から除外する。
      const normalIncomplete = servant.skills.some(level => Number(level) < 10);
      const appendIncomplete = appendList.some(item => Number(item.level) < 10);
      const normalPossible = normalIncomplete && isMaterialSetAvailable(normalMaterials, normalQp);
      const appendPossible = appendIncomplete && isMaterialSetAvailable(appendMaterials, appendQp);
      const bothMaterials = new Map();
      mergeMaterialMaps(bothMaterials, normalMaterials);
      mergeMaterialMaps(bothMaterials, appendMaterials);
      const bothPossible = normalIncomplete && appendIncomplete &&
        isMaterialSetAvailable(bothMaterials, normalQp + appendQp);

      return {
        servant,
        normalIncomplete,
        appendIncomplete,
        normalPossible,
        appendPossible,
        bothPossible,
        normalMaterials,
        appendMaterials,
        normalQp,
        appendQp
      };
    }));

    results.forEach(result => {
      if (result.status === "fulfilled") {
        completed += 1;
        evaluated.push(result.value);
      } else {
        failed += 1;
        console.warn("素材データを取得できませんでした:", result.reason);
      }
    });
    materialsStatus.textContent = `素材データ取得中… ${completed + failed}/${ownedServants.length}騎`;
  }

  materialReadinessResults = evaluated;
  const filteredResults = evaluated.filter(result => {
    if (readinessMode === "normal") return result.normalPossible;
    if (readinessMode === "append") return result.appendPossible;
    if (readinessMode === "both") return result.bothPossible;
    return true;
  });

  // 選択した育成可能条件に該当するサーヴァント分だけ、必要素材を集計。
  materialTotals = new Map();
  materialQpTotal = 0;
  for (const result of filteredResults) {
    const { servant, normalMaterials, appendMaterials, normalQp, appendQp } = result;
    mergeMaterialMaps(materialTotals, normalMaterials);
    mergeMaterialMaps(materialTotals, appendMaterials);
    materialQpTotal += normalQp + appendQp;
    const detail = await fetchMaterialDetail(servant);
    materialQpTotal += addAscensionRange(materialTotals, detail.ascensionMaterials, servant.ascension);
  }
  if (materialQpTotal > 0) {
    materialTotals.set("__qp__", { id: "__qp__", name: "QP", amount: materialQpTotal });
  }

  materialCalculationReady = true;
  materialsServantCount.textContent = `${filteredResults.length}騎`;
  materialsQpTotal.textContent = addComma(materialQpTotal);
  renderMaterialsTable();
  renderMaterialReadinessList();
  materialsStatus.textContent = failed
    ? `${completed}騎分を判定しました。${failed}騎はデータ取得に失敗したため、通信を確認して再計算してください。`
    : `${filteredResults.length}騎が選択した条件に該当します（判定対象 ${completed}騎）。`;
  calculateMaterialsButton.disabled = false;
}

function renderMaterialReadinessList() {
  if (!materialsReadinessList) return;
  materialsReadinessList.replaceChildren();
  const mode = materialsReadinessFilter.value;
  const heading = mode === "normal" ? "通常スキルLv.10可能なサーヴァント"
    : mode === "append" ? "アペンドLv.10可能なサーヴァント"
    : mode === "both" ? "通常・アペンド両方Lv.10可能なサーヴァント"
    : "育成可能状況一覧";

  const results = materialReadinessResults.filter(result => {
    if (mode === "normal") return result.normalPossible;
    if (mode === "append") return result.appendPossible;
    if (mode === "both") return result.bothPossible;
    return result.normalPossible || result.appendPossible;
  });

  // 育成可能一覧は折りたたみ式。初期状態は閉じておく。
  const details = document.createElement("details");
  details.className = "readiness-collapsible";
  const summary = document.createElement("summary");
  summary.textContent = `${heading}（${results.length}騎）`;
  const list = document.createElement("div");
  list.className = "readiness-servant-list";
  if (!results.length) {
    const empty = document.createElement("p");
    empty.className = "materials-empty-note";
    empty.textContent = "該当するサーヴァントはいません。";
    list.appendChild(empty);
  } else {
    results.forEach(result => {
      const item = document.createElement("div");
      item.className = "readiness-servant-item";
      const name = document.createElement("span");
      name.textContent = result.servant.name;
      const status = document.createElement("span");
      status.className = "readiness-status";
      status.textContent = mode === "all"
        ? `通常 ${result.normalPossible ? "○" : "×"} ／ アペンド ${result.appendPossible ? "○" : "×"}`
        : "育成可能";
      item.append(name, status);
      list.appendChild(item);
    });
  }
  details.append(summary, list);
  materialsReadinessList.append(details);
}

function renderMaterialsTable() {
  materialsTableBody.replaceChildren();
  if (!materialCalculationReady || materialTotals.size === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.className = "materials-empty";
    cell.textContent = materialCalculationReady ? "必要素材はありません。" : "まだ計算されていません。";
    row.appendChild(cell);
    materialsTableBody.appendChild(row);
    return;
  }

  const classGemOrder = ["剣", "弓", "槍", "騎", "術", "殺", "狂", "裁", "讐", "分", "月", "降", "臨"];
  function getMaterialOrder(material) {
    if (material.id === "__qp__") return [0, 0, 0, ""];
    const name = String(material.name || "");
    // 伝承結晶は背景レアリティに関係なく、常に一覧の最後に配置する。
    if (name.includes("伝承結晶")) return [99, 0, 0, name];
    const gemTier = name.includes("輝石") ? 0 : name.includes("魔石") ? 1 : name.includes("秘石") ? 2 : -1;
    if (gemTier >= 0) {
      const classPrefix = classGemOrder.findIndex(prefix => name.startsWith(prefix));
      return [2, classPrefix < 0 ? 99 : classPrefix, gemTier, name];
    }
    const background = String(material.background || "").toLowerCase();
    const rarityOrder = {
      bronze: 0, silver: 1, gold: 2,
      piece: 1, monument: 2,
      zero: 3
    };
    return [3 + (rarityOrder[background] ?? 4), 0, 0, name];
  }
  const rows = [...materialTotals.values()].sort((a, b) => {
    const aa = getMaterialOrder(a);
    const bb = getMaterialOrder(b);
    for (let i = 0; i < aa.length; i += 1) {
      if (aa[i] < bb[i]) return -1;
      if (aa[i] > bb[i]) return 1;
    }
    return 0;
  });
  rows.forEach(material => {
    const owned = Math.max(0, Number(materialInventory[material.id]) || 0);
    const shortage = Math.max(0, material.amount - owned);
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    nameCell.textContent = material.name;
    const requiredCell = document.createElement("td");
    requiredCell.textContent = addComma(material.amount);
    const inventoryCell = document.createElement("td");
    inventoryCell.textContent = addComma(owned);
    const shortageCell = document.createElement("td");
    shortageCell.textContent = addComma(shortage);
    shortageCell.className = shortage > 0 ? "materials-shortage" : "materials-enough";
    row.append(nameCell, requiredCell, inventoryCell, shortageCell);
    materialsTableBody.appendChild(row);
  });
}

function getInventoryOrder(material) {
  if (material.id === "__qp__") return [0, 0, 0, 0, ""];
  const name = String(material.name || "");
  if (name.includes("伝承結晶")) return [99, 0, 0, 0, name];
  const gemTier = name.includes("輝石") ? 0 : name.includes("魔石") ? 1 : name.includes("秘石") ? 2 : -1;
  if (gemTier >= 0) {
    const classGemOrder = ["剣", "弓", "槍", "騎", "術", "殺", "狂", "裁", "讐", "分", "月", "降", "臨"];
    const classPrefix = classGemOrder.findIndex(prefix => name.startsWith(prefix));
    return [2, classPrefix < 0 ? 99 : classPrefix, gemTier, Number(material.priority ?? 0), material.name];
  }
  const background = String(material.background || "").toLowerCase();
  const rarityOrder = { bronze: 0, silver: 1, gold: 2, piece: 1, monument: 2, zero: 3 };
  const group = 3 + (rarityOrder[background] ?? 4);
  // レア素材はゲームデータのpriority順を優先。未設定ならAPI元データ順を使う。
  const order = material.priority !== null && material.priority !== undefined
    ? Number(material.priority)
    : Number(material.sourceOrder ?? 999999);
  return [group, order, Number(material.sourceOrder ?? 0), name];
}

function compareInventoryItems(a, b) {
  const aa = getInventoryOrder(a);
  const bb = getInventoryOrder(b);
  for (let i = 0; i < aa.length; i += 1) {
    if (aa[i] < bb[i]) return -1;
    if (aa[i] > bb[i]) return 1;
  }
  return 0;
}

function normalizeInventoryCatalog(data) {
  const source = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : Object.values(data || {});
  const items = source.filter(item => item && item.id !== undefined && item.name);
  const excludedPattern = /クラススコア|グランド\s*クラススコア|グランド\s*スコア|星冠の結晶|星光の砂|星冠|トーチ|夢火|コード.?オープナー|コード.?リムーバー|コマンドカード|コマンドコード|絆|bond|class.?score|grand.?score|command.?card|command.?code|遡行の羅針盤/i;

  // APIの item.type だけではクラススコア等の素材も skillLvUp に分類される場合がある。
  // uses の用途情報を確認し、通常スキル／アペンドスキルの強化用途が明示された素材だけ採用する。
  const usable = items.filter(item => {
    const name = String(item.name || "");
    const type = String(item.type || "");
    if (excludedPattern.test(`${type} ${name}`)) return false;

    const uses = Array.isArray(item.uses) ? item.uses : [];
    const useTexts = uses.map(use => {
      if (typeof use === "string") return use;
      if (!use || typeof use !== "object") return "";
      return [use.type, use.name, use.target, use.category, use.detail]
        .filter(Boolean).join(" ");
    });
    const hasSkillUse = useTexts.some(value =>
      /(^|[^a-z])(skillLvUp|appendSkillLvUp|appendSkill)([^a-z]|$)|スキル強化|アペンドスキル/i.test(value)
    );
    const hasForbiddenUse = useTexts.some(value =>
      /classBoard|grandClass|commandCode|commandCard|bond|class.?score|絆|クラススコア|コマンド/i.test(value)
    );
    // typeがスキル強化素材を示すデータも採用しつつ、明示的な除外条件を最優先する。
    return (type === "skillLvUp" || type === "appendSkill" || hasSkillUse) && !hasForbiddenUse;
  });

  const byId = new Map();
  usable.forEach(item => {
    const id = String(item.id);
    byId.set(id, {
      id,
      name: item.name,
      background: item.background || "",
      type: item.type || "",
      priority: Number.isFinite(Number(item.priority)) ? Number(item.priority) : null,
      sourceOrder: source.indexOf(item),
      icon: typeof item.icon === "string" ? item.icon : (item.icon?.url || item.icon?.image || "")
    });
  });
  // QPは通常スキル・アペンドの強化に必要なため、所持管理対象に含める。
  byId.set("__qp__", { id: "__qp__", name: "QP", background: "gold", icon: "assets/qp-crystal.png" });
  return [...byId.values()].sort(compareInventoryItems);
}

async function loadInventoryCatalog(force = false) {
  if (inventoryCatalogLoading) return;
  if (inventoryCatalogLoaded && !force) {
    renderInventoryCatalog();
    return;
  }
  inventoryCatalogLoading = true;
  refreshInventoryButton.disabled = true;
  inventoryStatus.textContent = "ゲーム内アイテム一覧を取得中…";
  try {
    const response = await fetch("https://api.atlasacademy.io/export/JP/nice_item.json");
    if (!response.ok) throw new Error(`API error ${response.status}`);
    const data = await response.json();
    inventoryCatalog = normalizeInventoryCatalog(data);
    inventoryCatalogLoaded = true;
    inventoryStatus.textContent = `${inventoryCatalog.length - 1}種類のスキル強化素材を読み込みました。入力内容は自動保存されます。`;
    renderInventoryCatalog();
  } catch (error) {
    console.error("所持アイテム一覧を取得できませんでした:", error);
    const fallback = new Map();
    materialTotals.forEach(item => fallback.set(item.id, item));
    Object.keys(materialInventory).forEach(id => {
      if (!fallback.has(id) && id !== "__qp__") {
        fallback.set(id, { id, name: `素材ID ${id}`, background: "" });
      }
    });
    fallback.set("__qp__", { id: "__qp__", name: "QP", background: "gold", icon: "assets/qp-crystal.png" });
    inventoryCatalog = [...fallback.values()].sort(compareInventoryItems);
    inventoryStatus.textContent = "全アイテム一覧を取得できませんでした。計算に登場した素材と登録済み素材のみ表示しています。通信後に再取得できます。";
    renderInventoryCatalog();
  } finally {
    inventoryCatalogLoading = false;
    refreshInventoryButton.disabled = false;
  }
}

function inventoryGroupName(material) {
  const order = getInventoryOrder(material)[0];
  if (order >= 99) return "伝承結晶";
  return ["QP", "", "クラス別スキル石", "銅素材", "銀素材", "金素材", "その他"][order] || "その他";
}

function renderInventoryCatalog() {
  inventoryGroups.replaceChildren();
  if (!inventoryCatalog.length) {
    const empty = document.createElement("div");
    empty.className = "inventory-empty";
    empty.textContent = "表示できるアイテムがありません。";
    inventoryGroups.appendChild(empty);
    return;
  }
  const query = String(inventorySearch.value || "").trim().toLowerCase();
  const filtered = inventoryCatalog.filter(item => item.name.toLowerCase().includes(query));
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "inventory-empty";
    empty.textContent = "該当する素材がありません。";
    inventoryGroups.appendChild(empty);
    return;
  }
  const groups = new Map();
  filtered.forEach(item => {
    const groupName = inventoryGroupName(item);
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName).push(item);
  });
  groups.forEach((items, groupName) => {
    const section = document.createElement("section");
    section.className = "inventory-group";
    const heading = document.createElement("h3");
    heading.textContent = groupName;
    const grid = document.createElement("div");
    grid.className = "inventory-grid";
    items.forEach(item => {
      const card = document.createElement("div");
      card.className = "inventory-item";
      if (item.icon) {
        const image = document.createElement("img");
        image.className = "inventory-item-icon";
        image.src = item.icon;
        image.alt = "";
        image.loading = "lazy";
        image.onerror = () => image.replaceWith(makeInventoryPlaceholder());
        card.appendChild(image);
      } else {
        card.appendChild(makeInventoryPlaceholder("◇"));
      }
      const name = document.createElement("span");
      name.className = "inventory-item-name";
      name.textContent = item.name;
      const input = document.createElement("input");
      input.type = "number";
      if (item.id === "__qp__") input.classList.add("inventory-qp-input");
      input.min = "0";
      input.step = "1";
      input.inputMode = "numeric";
      input.value = String(Math.max(0, Number(materialInventory[item.id]) || 0));
      input.setAttribute("aria-label", `${item.name}の現在の所持数`);
      input.addEventListener("change", () => {
        const next = Math.max(0, Math.floor(Number(input.value) || 0));
        materialInventory[item.id] = next;
        input.value = String(next);
        saveMaterialInventory();
        if (materialCalculationReady) calculateMaterials();
      });
      card.append(name, input);
      grid.appendChild(card);
    });
    section.append(heading, grid);
    inventoryGroups.appendChild(section);
  });
}

function makeInventoryPlaceholder(label = "◇") {
  const placeholder = document.createElement("span");
  placeholder.className = "inventory-item-placeholder";
  placeholder.textContent = label;
  return placeholder;
}

function setMaterialsTab(tab) {
  const showInventory = tab === "inventory";
  requiredMaterialsView.hidden = showInventory;
  inventoryMaterialsView.hidden = !showInventory;
  requiredMaterialsTab.classList.toggle("is-active", !showInventory);
  inventoryMaterialsTab.classList.toggle("is-active", showInventory);
  requiredMaterialsTab.setAttribute("aria-pressed", String(!showInventory));
  inventoryMaterialsTab.setAttribute("aria-pressed", String(showInventory));
  if (showInventory) loadInventoryCatalog();
}

function setMainPage(page) {
  const showRoster = page === "roster";
  const showMaterials = page === "inventory";
  rosterPage.hidden = !showRoster;
  materialsPage.hidden = !showMaterials;
  partyPage.hidden = true;
  partyPageButton.classList.remove("is-active");
  rosterPageButton.classList.toggle("is-active", showRoster);
  inventoryPageButton.classList.toggle("is-active", page === "inventory");
  if (showMaterials) setMaterialsTab("inventory");
}

rosterPageButton.addEventListener("click", () => setMainPage("roster"));
inventoryPageButton.addEventListener("click", () => setMainPage("inventory"));
requiredMaterialsTab.addEventListener("click", () => setMaterialsTab("required"));
inventoryMaterialsTab.addEventListener("click", () => setMaterialsTab("inventory"));
calculateMaterialsButton.addEventListener("click", calculateMaterials);
materialsClassFilter.addEventListener("change", () => { if (materialCalculationReady) calculateMaterials(); });
materialsRarityFilter.addEventListener("change", () => { if (materialCalculationReady) calculateMaterials(); });
materialsReadinessFilter.addEventListener("change", () => { if (materialCalculationReady) calculateMaterials(); });
refreshInventoryButton.addEventListener("click", () => loadInventoryCatalog(true));
inventorySearch.addEventListener("input", renderInventoryCatalog);
includeAppendsInput.addEventListener("change", () => {
  if (materialCalculationReady) calculateMaterials();
});


// パーティー管理：編成・礼装・クエスト・攻略手順を独立保存する。
const PARTY_STORAGE_KEY = "fgo-servant-manager-parties-v1";
const partyPageButton = document.getElementById("party-page-button");
const partyPage = document.getElementById("party-page");
const partyList = document.getElementById("party-list");
const partyEmpty = document.getElementById("party-empty");
const partyForm = document.getElementById("party-form");
const partyNameInput = document.getElementById("party-name");
const partyQuestInput = document.getElementById("party-quest");
const partyQuestType = document.getElementById("party-quest-type");
const partyMysticCode = document.getElementById("party-mystic-code");
const partySteps = document.getElementById("party-steps");
const frontSlots = document.getElementById("party-front-slots");
const backSlots = document.getElementById("party-back-slots");
const servantOptions = document.getElementById("party-servant-options");
const ceOptions = document.getElementById("party-ce-options");
const bondCeOptions = document.getElementById("party-bond-ce-options");
let partyRecords = loadPartyRecords();
let activePartyId = null;
let partyCraftEssences = [];
let partyMysticCodes = [];
let partyBondCraftEssences = [];

function loadPartyRecords() {
  try { const saved = JSON.parse(localStorage.getItem(PARTY_STORAGE_KEY) || "[]"); return Array.isArray(saved) ? saved : []; }
  catch { return []; }
}
function savePartyRecords() { localStorage.setItem(PARTY_STORAGE_KEY, JSON.stringify(partyRecords)); }
function makePartyId() { return `party-${Date.now()}-${Math.random().toString(36).slice(2,8)}`; }
function safeText(value) { return String(value ?? ""); }

const partyQuestChoices = {
  event: ["フリークエスト Lv90+", "フリークエスト Lv90++"],
  ordeal: ["フリークエスト"],
  grand: ["セイバー", "アーチャー", "ランサー", "ライダー", "キャスター", "アサシン", "バーサーカー", "エクストラⅠ", "エクストラⅡ"]
};
function refreshQuestChoices(selected = "") {
  const choices = partyQuestChoices[partyQuestType.value] || [];
  partyQuestInput.replaceChildren();
  choices.forEach(name => partyQuestInput.add(new Option(name, name)));
  if (selected && !choices.includes(selected)) partyQuestInput.add(new Option(selected, selected));
  if (selected) partyQuestInput.value = selected;
}
partyQuestType.addEventListener("change", () => refreshQuestChoices());

function getServantLabel(servant) { return `${servant.name}（${servant.className}）`; }
function findPartyServant(value, id = "") {
  if (id) { const byId=servants.find(x=>String(x.id)===String(id)); if(byId)return byId; }
  const text=String(value||"").trim();
  return servants.find(x=>getServantLabel(x)===text) || servants.find(x=>x.name===text) || null;
}
function refreshServantSuggestions() {
  servantOptions.replaceChildren();
  // 同名の別クラスを区別するため、候補の値にクラス名も含める。
  servants.forEach(servant => servantOptions.appendChild(new Option(getServantLabel(servant), getServantLabel(servant))));
}
function updatePartyUnitImage(img, servant) {
  img.hidden=true; img.removeAttribute("src");
  if(!servant)return;
  fetchServantDetail(servant).then(detail=>{
    const url=getStatusUrl(detail,{...servant,ascension:4});
    if(url && img.isConnected){img.src=url;img.hidden=false;}
  }).catch(error=>console.warn("パーティー画像の取得に失敗:",servant.name,error));
}
function addPartySlot(container, index, slotData = {}) {
  const card=document.createElement("div");card.className="party-unit-card";
  const heading=document.createElement("div");heading.className="party-unit-heading";
  const title=document.createElement("strong");title.textContent=`${index<3?"前衛":"後衛"} ${index%3+1}`;
  const role=document.createElement("select");role.className="party-slot-role";
  [["own","自前"],["support","サポート"],["grand","自前グランド"],["support-grand","サポートグランド"],["free","自由枠"],["empty","空欄"]].forEach(([v,l])=>role.add(new Option(l,v)));
  role.value=slotData.role||"own";heading.append(title,role);

  const body=document.createElement("div");body.className="party-unit-body";
  const visual=document.createElement("div");visual.className="party-unit-visual";
  const portrait=document.createElement("img");portrait.className="party-unit-portrait";portrait.alt="";portrait.hidden=true;
  const skillBox=document.createElement("div");skillBox.className="party-skill-levels";
  const skillTitle=document.createElement("strong");skillTitle.textContent="スキルLv（自由入力）";skillBox.append(skillTitle);
  const skillInputs=[];
  const addSkillGroup=(label,count,prefix)=>{
    const group=document.createElement("div");group.className="party-skill-group";
    const caption=document.createElement("span");caption.textContent=label;group.append(caption);
    for(let i=0;i<count;i++){
      const input=document.createElement("input");input.type="text";input.inputMode="numeric";input.placeholder=String(i+1);input.className="party-skill-level";input.value=(slotData[prefix]||[])[i]??"";input.setAttribute("aria-label",`${label}${i+1}レベル`);group.append(input);skillInputs.push(input);
    }
    skillBox.append(group);
  };
  addSkillGroup("通常",3,"normalSkills");addSkillGroup("アペンド",5,"appendSkills");
  visual.append(portrait,skillBox);

  const info=document.createElement("div");info.className="party-unit-info";
  const nameLabel=document.createElement("label");nameLabel.textContent="サーヴァント";
  const name=document.createElement("input");name.type="text";name.setAttribute("list","party-servant-options");name.placeholder="名前・クラスで検索";name.className="party-unit-name";
  const selectedServant=findPartyServant(slotData.name,slotData.servantId||slotData.id);
  name.value=selectedServant?getServantLabel(selectedServant):(slotData.name||"");nameLabel.append(name);
  const ceLabel=document.createElement("label");ceLabel.textContent="概念礼装";
  const ce=document.createElement("input");ce.type="text";ce.setAttribute("list","party-ce-options");ce.placeholder="礼装名の一部で検索";ce.className="party-unit-ce";ce.value=slotData.ce||"";ceLabel.append(ce);
  const ceIcon=document.createElement("img");ceIcon.className="party-ce-icon";ceIcon.alt="";ceIcon.hidden=true;
  const ceRow=document.createElement("div");ceRow.className="party-ce-row";ceRow.append(ceIcon,ceLabel);
  ce.addEventListener("input",()=>setCeIcon(ce.value,ceIcon));ce.addEventListener("change",()=>setCeIcon(ce.value,ceIcon));setCeIcon(ce.value,ceIcon);

  const grandExtras=document.createElement("div");grandExtras.className="grand-slot-extras";
  const effectLabel=document.createElement("label");effectLabel.textContent="2つ目：絆礼装効果";
  const effect=document.createElement("select");effect.className="grand-bond-effect";effect.add(new Option("通常効果","normal"));effect.add(new Option("特別効果（NP+50%）","np50"));effect.value=slotData.grandEffect||"normal";effectLabel.append(effect);
  const fixedBond=document.createElement("div");fixedBond.className="grand-fixed-bond";fixedBond.textContent="3つ目：絆ポイントUP礼装";
  grandExtras.append(effectLabel,fixedBond);

  const syncServant=()=>{
    const servant=findPartyServant(name.value);
    card.dataset.servantId=servant?String(servant.id):"";
    updatePartyUnitImage(portrait,servant);
    refreshPartyActionServantOptions();
  };
  name.addEventListener("change",syncServant);name.addEventListener("input",()=>{if(findPartyServant(name.value))syncServant();});
  const syncRole=()=>{
    const isGrand=role.value==="grand"||role.value==="support-grand";
    card.classList.toggle("is-support",role.value==="support"||role.value==="support-grand");card.classList.toggle("is-free",role.value==="free");card.classList.toggle("is-grand",isGrand);
    name.disabled=role.value==="empty";ce.disabled=role.value==="empty";grandExtras.hidden=!isGrand;
    name.placeholder=role.value==="free"?"自由枠の内容を入力":"名前・クラスで検索";
    ceLabel.firstChild.textContent=isGrand?"1つ目：通常概念礼装":"概念礼装";
    title.textContent=`${index<3?"前衛":"後衛"} ${index%3+1}`;
  };
  role.addEventListener("change",()=>{syncRole();refreshPartyActionServantOptions();});syncRole();
  info.append(nameLabel,ceRow,grandExtras);body.append(visual,info);card.append(heading,body);container.append(card);
  if(selectedServant)updatePartyUnitImage(portrait,selectedServant);
}
function refreshPartyServantSlots(values=[]) {
  frontSlots.replaceChildren();backSlots.replaceChildren();
  for(let i=0;i<6;i++)addPartySlot(i<3?frontSlots:backSlots,i,values[i]||{});
  refreshPartyActionServantOptions();
}
function getPartyActionMembers(){
  const cards=[...frontSlots.querySelectorAll(".party-unit-card"),...backSlots.querySelectorAll(".party-unit-card")];
  const members=cards.map((card,index)=>{
    const role=card.querySelector(".party-slot-role").value;
    const name=card.querySelector(".party-unit-name").value.trim();
    const servant=findPartyServant(name,card.dataset.servantId||"");
    return {key:`slot:${index}`,role,name,servantId:servant?.id||"",label:`${name}${role==="support"||role==="support-grand"?"（サポート）":""}`};
  }).filter(x=>x.name&&x.role!=="empty"&&x.role!=="free");
  if(partyMysticCode.value) members.push({key:"master",role:"master",name:`マスター礼装：${partyMysticCode.value}`,label:`マスター礼装：${partyMysticCode.value}`});
  return members;
}
function refreshPartyActionServantOptions(){
  document.querySelectorAll(".party-action-servant").forEach(select=>{
    // DOMの再構築や編成枠の変更でselect.valueが空になる場合に備え、選択キーをdata属性にも保持する。
    const current=select.dataset.selectedKey || select.value || "";
    const previousLabel=select.selectedOptions[0]?.textContent||select.dataset.selectedLabel||"";
    const members=getPartyActionMembers();
    select.replaceChildren(new Option("行動するサーヴァントを選択",""));
    members.forEach(member=>select.add(new Option(member.label,member.key)));
    let restored=members.find(member=>member.key===current);
    if(!restored && current){
      restored=members.find(member=>member.name===current||member.label===current||member.label===previousLabel);
    }
    if(restored){
      select.value=restored.key;
      select.dataset.selectedKey=restored.key;
      select.dataset.selectedLabel=restored.label;
    } else if(current || previousLabel){
      // 編成から外された対象でも、登録済み手順の内容を消さずに表示する。
      const legacyValue=current||previousLabel;
      const legacyLabel=previousLabel||current;
      select.add(new Option(legacyLabel,legacyValue));
      select.value=legacyValue;
      select.dataset.selectedKey=legacyValue;
      select.dataset.selectedLabel=legacyLabel;
    } else {
      select.value="";
      select.dataset.selectedKey="";
      select.dataset.selectedLabel="";
    }
  });
}
function setCeIcon(name,image){const found=partyCraftEssences.find(x=>x.name===name);if(found?.icon){image.src=found.icon;image.hidden=false;}else{image.removeAttribute("src");image.hidden=true;}}
function addPartyAction(container,action={}){
  const row=document.createElement("div");row.className="party-action-row";
  const who=document.createElement("select");who.className="party-action-servant";
  who.addEventListener("change",()=>{
    who.dataset.selectedKey=who.value;
    who.dataset.selectedLabel=who.selectedOptions[0]?.textContent||"";
  });
  const detail=document.createElement("textarea");detail.rows=2;detail.className="party-action-detail";detail.placeholder="行動内容（例：スキル1・2をアタッカーに使用）";detail.value=action.detail||action.action||"";
  const remove=document.createElement("button");remove.type="button";remove.className="danger-action";remove.textContent="×";remove.title="行動を削除";remove.addEventListener("click",()=>row.remove());
  row.append(who,detail,remove);container.append(row);refreshPartyActionServantOptions();
  const saved=String(action.servantKey||action.servant||"");
  const members=getPartyActionMembers();
  const matched=members.find(member=>member.key===saved||member.name===saved||member.label===saved);
  if(matched){who.value=matched.key;who.dataset.selectedKey=matched.key;who.dataset.selectedLabel=matched.label;}
  else if(saved){who.add(new Option(action.servant||saved,saved));who.value=saved;who.dataset.selectedKey=saved;who.dataset.selectedLabel=action.servant||saved;}
}
function createPartyStep(step={}){
  const row=document.createElement("div");row.className="party-step";
  const meta=document.createElement("div");meta.className="party-step-meta";
  const phase=document.createElement("select");["WAVE 1","WAVE 2","WAVE 3","WAVE 4","WAVE 5"].forEach(x=>phase.add(new Option(x,x)));phase.value=step.phase||"WAVE 1";
  const turn=document.createElement("input");turn.type="text";turn.placeholder="ターン（任意）";turn.value=step.turn||"";meta.append(phase,turn);
  const detail=document.createElement("div");detail.className="party-step-detail";
  const actions=document.createElement("div");actions.className="party-step-actions-list";
  const oldActions=Array.isArray(step.actionsList)?step.actionsList:(step.actions||step.action?[{servant:"",detail:step.actions||step.action}]:[]);
  oldActions.forEach(action=>addPartyAction(actions,action));
  const add=document.createElement("button");add.type="button";add.className="secondary-action party-add-action";add.textContent="＋ 行動を追加";add.addEventListener("click",()=>addPartyAction(actions));
  detail.append(actions,add);
  const controls=document.createElement("div");controls.className="party-step-controls";
  const up=document.createElement("button");up.type="button";up.className="secondary-action";up.textContent="↑";up.title="上へ";up.addEventListener("click",()=>{if(row.previousElementSibling)partySteps.insertBefore(row,row.previousElementSibling);});
  const down=document.createElement("button");down.type="button";down.className="secondary-action";down.textContent="↓";down.title="下へ";down.addEventListener("click",()=>{if(row.nextElementSibling)partySteps.insertBefore(row.nextElementSibling,row);});
  const remove=document.createElement("button");remove.type="button";remove.className="danger-action";remove.textContent="削除";remove.addEventListener("click",()=>row.remove());
  controls.append(up,down,remove);row.append(meta,detail,controls);partySteps.append(row);
}
function renderPartyList() {
  partyList.replaceChildren();
  if(!partyRecords.length){const empty=document.createElement("p");empty.className="party-help";empty.textContent="登録パーティーはありません。";partyList.appendChild(empty);}
  partyRecords.forEach(record=>{
    const button=document.createElement("button");button.type="button";button.className="party-list-item"+(record.id===activePartyId?" is-active":"");
    const title=document.createElement("strong");title.textContent=record.name||"名称未設定";
    const sub=document.createElement("small");sub.textContent=[record.questTypeLabel||({event:"イベント",ordeal:"オーディール・コール",grand:"冠位戴冠戦"}[record.questType]||""),record.quest].filter(Boolean).join(" / ")||"クエスト未設定";
    const partySub=document.createElement("small");partySub.textContent=(record.slots||[]).filter(x=>x.name).map(x=>x.name).slice(0,3).join("・");
    button.append(title,sub,partySub);button.addEventListener("click",()=>openParty(record.id));partyList.appendChild(button);
  });
}
function openParty(id) {
  const r=partyRecords.find(x=>x.id===id);if(!r)return;activePartyId=id;partyEmpty.hidden=true;partyForm.hidden=false;
  partyNameInput.value=r.name||"";
  const legacyType={"イベント":"event","フリークエスト":"ordeal","メインクエスト":"event","高難易度":"event","その他":"event"};
  partyQuestType.value=partyQuestChoices[r.questType]?r.questType:(legacyType[r.questType]||"event");
  refreshQuestChoices(r.quest||"");partyMysticCode.value=r.mysticCode||"";showMysticCodeIcon();
  let slots=r.slots || (r.servants||[]).map(id=>({id,role:"own"}));
  if(r.grand?.enabled && !slots.some(x=>x.role==="grand"||x.role==="support-grand")) {
    const grandSlot={role:"grand",name:r.grand.name||"",ce:r.grand.ces?.[0]||"",grandEffect:r.grand.effect||"normal"};
    const emptyIndex=slots.findIndex(x=>!x.name || x.role==="empty");
    if(emptyIndex>=0) slots[emptyIndex]=grandSlot; else slots.push(grandSlot);
  }
  refreshPartyServantSlots(slots);
  partySteps.replaceChildren();(r.steps||[]).forEach(createPartyStep);refreshPartyActionServantOptions();renderPartyList();
}
function newParty(){const r={id:makePartyId(),name:"新しいパーティー",questType:"event",quest:partyQuestChoices.event[0],mysticCode:"",slots:[],grand:{enabled:false,name:"",ces:[]},memo:"",steps:[]};partyRecords.unshift(r);savePartyRecords();openParty(r.id);partyNameInput.focus();}
function collectPartyForm(){
  const cards=[...frontSlots.querySelectorAll(".party-unit-card"),...backSlots.querySelectorAll(".party-unit-card")];
  const slots=cards.map(card=>{const name=card.querySelector(".party-unit-name").value.trim();const servant=findPartyServant(name);return {role:card.querySelector(".party-slot-role").value,name,servantId:servant?.id||"",className:servant?.className||"",ce:card.querySelector(".party-unit-ce").value.trim(),grandEffect:card.querySelector(".grand-bond-effect")?.value||"normal",normalSkills:[...card.querySelectorAll(".party-skill-group")].slice(0,1).flatMap(g=>[...g.querySelectorAll("input")].map(i=>i.value)),appendSkills:[...card.querySelectorAll(".party-skill-group")].slice(1).flatMap(g=>[...g.querySelectorAll("input")].map(i=>i.value))};});
  const grandSlot=slots.find(x=>x.role==="grand"||x.role==="support-grand");
  return {id:activePartyId,name:partyNameInput.value.trim()||"名称未設定",questType:partyQuestType.value,quest:partyQuestInput.value,mysticCode:partyMysticCode.value,slots,grand:{enabled:!!grandSlot,name:grandSlot?.name||"",ces:grandSlot?[grandSlot.ce,"絆礼装（"+(grandSlot.grandEffect==="np50"?"NP+50%":"通常効果")+"）","絆ポイントUP礼装"]:[],effect:grandSlot?.grandEffect||"normal",role:grandSlot?.role||"grand"},steps:[...partySteps.querySelectorAll(".party-step")].map(row=>({phase:row.querySelector(".party-step-meta select").value,turn:row.querySelector(".party-step-meta input").value.trim(),actionsList:[...row.querySelectorAll(".party-action-row")].map(a=>({servantKey:a.querySelector(".party-action-servant").dataset.selectedKey||a.querySelector(".party-action-servant").value,servant:a.querySelector(".party-action-servant").selectedOptions[0]?.textContent||a.querySelector(".party-action-servant").dataset.selectedLabel||"",detail:a.querySelector(".party-action-detail").value.trim()}))}))};
}
function saveActiveParty(){if(!activePartyId)return;const updated=collectPartyForm();const i=partyRecords.findIndex(x=>x.id===activePartyId);if(i>=0)partyRecords[i]=updated;savePartyRecords();renderPartyList();}

async function fetchJsonWithTimeout(url, timeoutMs=15000) {
  const controller = new AbortController(); const timer = setTimeout(()=>controller.abort(),timeoutMs);
  try { const response=await fetch(url,{signal:controller.signal}); if(!response.ok) throw new Error(`HTTP ${response.status}`); return await response.json(); }
  finally { clearTimeout(timer); }
}
async function loadPartyReferenceData(){
  refreshServantSuggestions();
  // 礼装・マスター礼装はAtlas Academyの静的エクスポートを使い、個別APIの応答待ちで固まらないようにする。
  const ceTask=fetchJsonWithTimeout("https://api.atlasacademy.io/export/JP/nice_equip.json",25000);
  const mcTask=fetchJsonWithTimeout("https://api.atlasacademy.io/export/JP/nice_mystic_code.json",25000);
  const [ceResult,mcResult]=await Promise.allSettled([ceTask,mcTask]);
  if(ceResult.status==="fulfilled"){
    const raw=ceResult.value;
    partyCraftEssences=(Array.isArray(raw)?raw:[]).map(x=>({id:x.id,name:x.name||x.originalName||"",icon:x.extraAssets?.charaGraph?.ascension?.[0]||x.extraAssets?.equipFace?.[0]||x.face||"",searchText:JSON.stringify(x)})).filter(x=>x.name);
    ceOptions.replaceChildren();partyCraftEssences.forEach(x=>ceOptions.appendChild(new Option(x.name,x.name)));
    partyBondCraftEssences=partyCraftEssences.filter(x=>/絆ポイント|絆獲得量|絆pt/i.test(x.searchText));
    bondCeOptions.replaceChildren();partyBondCraftEssences.forEach(x=>bondCeOptions.appendChild(new Option(x.name,x.name)));
    document.querySelectorAll(".party-unit-ce").forEach(input=>{const icon=input.closest(".party-ce-row")?.querySelector("img");if(icon)setCeIcon(input.value,icon);});
    document.querySelectorAll(".party-bond-ce").forEach(input=>{const icon=input.closest(".party-ce-row")?.querySelector("img");if(icon)setCeIcon(input.value,icon);});
  } else { console.warn("概念礼装データの取得に失敗しました",ceResult.reason); }
  if(mcResult.status==="fulfilled"){
    const selectedMystic=partyMysticCode.value; const raw=mcResult.value;
    partyMysticCodes=(Array.isArray(raw)?raw:[]).map(x=>({id:x.id,name:x.name||x.originalName||"",icon:x.extraAssets?.masterFace?.[0]||x.extraAssets?.master?.[0]||x.icon||""})).filter(x=>x.name);
    partyMysticCode.replaceChildren();partyMysticCode.add(new Option("選択してください",""));
    partyMysticCodes.forEach(x=>partyMysticCode.add(new Option(x.name,x.name)));
    if(selectedMystic&&!partyMysticCodes.some(x=>x.name===selectedMystic))partyMysticCode.add(new Option(selectedMystic,selectedMystic));
    partyMysticCode.value=selectedMystic;showMysticCodeIcon();
  } else {
    console.warn("マスター礼装データの取得に失敗しました",mcResult.reason);
    const selectedMystic=partyMysticCode.value;partyMysticCode.replaceChildren();partyMysticCode.add(new Option("マスター礼装を読み込めませんでした（再読み込みしてください）",""));
    if(selectedMystic)partyMysticCode.add(new Option(selectedMystic,selectedMystic));partyMysticCode.value=selectedMystic;
  }
}
function showMysticCodeIcon(){const box=document.getElementById("mystic-code-preview");box.replaceChildren();const mc=partyMysticCodes.find(x=>x.name===partyMysticCode.value);if(mc?.icon){const img=document.createElement("img");img.src=mc.icon;img.alt="";box.append(img);}if(partyMysticCode.value){const name=document.createElement("span");name.textContent=partyMysticCode.value;box.append(name);}}
partyMysticCode.addEventListener("change",()=>{showMysticCodeIcon();refreshPartyActionServantOptions();});

document.getElementById("new-party-button").addEventListener("click",newParty);
document.getElementById("add-party-step").addEventListener("click",()=>createPartyStep());
document.getElementById("save-party-button").addEventListener("click",()=>{try{saveActiveParty();alert("パーティーを保存しました。");}catch(error){console.error("パーティーの保存に失敗しました",error);alert("保存に失敗しました。入力内容を確認して、もう一度試してください。");}});
document.getElementById("duplicate-party-button").addEventListener("click",()=>{if(!activePartyId)return;saveActiveParty();const source=partyRecords.find(x=>x.id===activePartyId);const copy=JSON.parse(JSON.stringify(source));copy.id=makePartyId();copy.name=`${source.name}（コピー）`;partyRecords.unshift(copy);savePartyRecords();openParty(copy.id);});
document.getElementById("delete-party-button").addEventListener("click",()=>{if(!activePartyId||!confirm("このパーティーを削除しますか？"))return;partyRecords=partyRecords.filter(x=>x.id!==activePartyId);activePartyId=null;savePartyRecords();renderPartyList();partyForm.hidden=true;partyEmpty.hidden=false;});
partyPageButton.addEventListener("click",()=>{rosterPage.hidden=true;materialsPage.hidden=true;partyPage.hidden=false;rosterPageButton.classList.remove("is-active");inventoryPageButton.classList.remove("is-active");partyPageButton.classList.add("is-active");renderPartyList();if(!activePartyId&&partyRecords.length)openParty(partyRecords[0].id);refreshServantSuggestions();});
loadPartyReferenceData();
