import React, { useMemo, useState } from "react";
import btsDirectory from "../data/btsBranches.json";
import type { BtsBranch } from "../types";

const BRANCHES = (btsDirectory as { branches: BtsBranch[] }).branches;
const REGIONS = [...new Set(BRANCHES.map((branch) => branch.region))];

interface BtsBranchPickerProps {
  language?: "uz" | "ru" | "en";
  selectedBranch: BtsBranch | null;
  onSelect: (branch: BtsBranch | null) => void;
}

const normalize = (value: string) =>
  value
    .toLocaleLowerCase()
    .replace(/[’‘ʻʼ`']/g, "")
    .replace(/ғ/g, "g")
    .replace(/қ/g, "q")
    .replace(/ў/g, "o")
    .replace(/ҳ/g, "h")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .trim();

export const BtsBranchPicker: React.FC<BtsBranchPickerProps> = ({
  language = "uz",
  selectedBranch,
  onSelect,
}) => {
  const isRu = language === "ru";
  const isEn = language === "en";
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [district, setDistrict] = useState("");
  const [visibleCount, setVisibleCount] = useState(20);
  // Show branch cards only after a district is selected or a search is entered.
  const shouldShowResults = Boolean(query.trim() || district);

  const districts = useMemo(
    () => [...new Set(BRANCHES.filter((item) => !region || item.region === region).map((item) => item.district))],
    [region],
  );

  const results = useMemo(() => {
    const q = normalize(query);
    return BRANCHES.filter((item) => {
      if (region && item.region !== region) return false;
      if (district && item.district !== district) return false;
      if (!q) return true;
      return normalize([
        item.code,
        item.name,
        item.region,
        item.district,
        item.address,
        item.landmark,
      ].join(" ")).includes(q);
    });
  }, [query, region, district]);

  const otherResults = useMemo(
    () => selectedBranch
      ? results.filter((item) => item.code !== selectedBranch.code)
      : results,
    [results, selectedBranch],
  );

  const label = (uz: string, ru: string, en: string) => isRu ? ru : isEn ? en : uz;
  const fieldStyle: React.CSSProperties = {
    width: "100%",
    minWidth: 0,
    padding: "11px 12px",
    borderRadius: 12,
    border: "1px solid var(--border-input)",
    background: "var(--bg-input)",
    color: "var(--text-main)",
    fontSize: 13,
    boxSizing: "border-box",
  };
  const cardStyle: React.CSSProperties = {
    border: "1px solid var(--border-color)",
    borderRadius: 14,
    padding: 12,
    background: "var(--bg-card)",
    minWidth: 0,
  };

  return (
    <section
      className="checkoutCard modernCard notranslate"
      translate="no"
      aria-labelledby="bts-branch-picker-title"
      style={{
        background: "var(--bg-card)",
        border: "1px solid var(--border-color)",
        borderRadius: 20,
        padding: "18px 16px",
        marginBottom: 14,
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <div style={{ width: 34, height: 34, borderRadius: 12, display: "grid", placeItems: "center", background: "rgba(14,165,233,.12)", fontSize: 18 }}>📦</div>
        <div style={{ minWidth: 0 }}>
          <h3 id="bts-branch-picker-title" style={{ margin: 0, fontSize: 15, fontWeight: 850, color: "var(--text-main)" }}>
            {label("BTS Pochta filialini tanlang", "Выберите отделение BTS", "Choose a BTS branch")}
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 11, color: "var(--text-muted)" }}>
            {label("Buyurtmangiz tanlangan BTS filialiga yetkaziladi", "Заказ будет доставлен в выбранное отделение BTS", "Your order will be delivered to the selected BTS branch")}
          </p>
        </div>
      </div>

      <div style={{ display: "grid", gap: 9, marginTop: 14 }}>
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setVisibleCount(20);
          }}
          placeholder={label("Filial nomi, kodi, manzili yoki mo‘ljal bo‘yicha qidirish…", "Поиск по названию, коду, адресу или ориентиру…", "Search by branch name, code, address or landmark…")}
          aria-label={label("BTS filiallarini qidirish", "Поиск отделений BTS", "Search BTS branches")}
          style={fieldStyle}
        />

        <div className="twoInputs" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 9 }}>
          <select
            value={region}
            onChange={(event) => {
              setRegion(event.target.value);
              setDistrict("");
              setVisibleCount(20);
            }}
            aria-label={label("Viloyat", "Область", "Region")}
            style={fieldStyle}
          >
            <option value="">{label("Barcha viloyatlar", "Все регионы", "All regions")}</option>
            {REGIONS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select
            value={district}
            disabled={!region}

            onChange={(event) => {
              setDistrict(event.target.value);
              setVisibleCount(20);
            }}
            aria-label={label("Tuman yoki shahar", "Район или город", "District or city")}
            style={fieldStyle}
          >
            <option value="">{region
              ? label("Tumanni tanlang", "Выберите район", "Select a district")
              : label("Avval viloyatni tanlang", "Сначала выберите регион", "Select a region first")}</option>
            {districts.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
      </div>

      <div style={{ display: selectedBranch ? "block" : "none", ...cardStyle, marginTop: 12, borderColor: "var(--primary)", background: "var(--bg-card-sub)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <b style={{ fontSize: 12, color: "var(--success-badge-color, #059669)" }}>
              {label("✓ Tanlangan filial", "✓ Выбранное отделение", "✓ Selected branch")}
            </b>
            <button type="button" onClick={() => onSelect(null)} style={{ border: 0, background: "transparent", color: "var(--text-muted)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              {label("Bekor qilish", "Сбросить", "Clear")}
            </button>
          </div>
          <div style={{ fontWeight: 850, fontSize: 14, marginTop: 7, color: "var(--text-main)" }}>
            {selectedBranch?.name ?? ""} <span style={{ color: "var(--text-muted)", fontWeight: 700 }}>№ {selectedBranch?.code ?? ""}</span>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.45, marginTop: 4, color: "var(--text-main)" }}>{selectedBranch?.address ?? ""}</div>
          {selectedBranch?.landmark ? <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>📍 {selectedBranch.landmark}</div> : null}
        </div>

      <div style={{ display: selectedBranch ? "none" : "block" }}>
      {!shouldShowResults ? (
        <div style={{ ...cardStyle, marginTop: 12, textAlign: "center", padding: "16px 12px" }}>
          <div style={{ fontSize: 20, marginBottom: 6 }}>📍</div>
          <b style={{ display: "block", fontSize: 12, color: "var(--text-main)" }}>
            {region
              ? label("Davom etish uchun tumanni tanlang", "Чтобы продолжить, выберите район", "Select a district to continue")
              : label("Filialni topish uchun qidiruvdan foydalaning", "Найдите отделение через поиск или фильтры", "Find a branch using search or filters")}
          </b>
          <p style={{ margin: "5px 0 0", fontSize: 11, lineHeight: 1.45, color: "var(--text-muted)" }}>
            {region
              ? label("Tanlangan viloyatdagi filiallarni ko‘rish uchun tuman ro‘yxatidan bittasini tanlang. Yoki qidiruvdan foydalaning.", "Выберите район, чтобы увидеть отделения в выбранном регионе. Также можно воспользоваться поиском.", "Choose a district to see branches in the selected region, or use search.")
              : label("Filial nomi yoki kodini yozing, yoki avval viloyatni, keyin tumanni tanlang. Barcha 405 ta filial hozircha yashirin.", "Введите название или код либо сначала выберите регион, затем район. Все 405 отделений пока скрыты.", "Search by branch name or code, or select a region and then a district. All 405 branches are hidden for now.")}
          </p>
        </div>
      ) : (
      <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, margin: "14px 0 8px" }}>
        <b style={{ fontSize: 12, color: "var(--text-main)" }}>
          {selectedBranch
            ? label("Boshqa filiallar", "Другие отделения", "Other branches")
            : label("Filiallar", "Отделения", "Branches")}
        </b>
        <span style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
          {isRu
            ? `Найдено: ${results.length} из ${BRANCHES.length}`
            : isEn
              ? `${results.length} found (of ${BRANCHES.length})`
              : `${results.length} ta topildi (jami ${BRANCHES.length} ta)`}
        </span>
      </div>

      {results.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>
          {label("Filial topilmadi. Qidiruv yoki hududni o‘zgartiring.", "Отделения не найдены. Измените поиск или регион.", "No branches found. Change your search or region.")}
        </div>
      ) : otherResults.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>
          {label("Ushbu qidiruvda faqat tanlangan filial mos keldi.", "По этому запросу подходит только выбранное отделение.", "The selected branch is the only match for this search.")}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {otherResults.slice(0, visibleCount).map((item) => {
            const isSelected = selectedBranch?.code === item.code;
            return (
              <article key={item.code} style={{ ...cardStyle, borderColor: isSelected ? "var(--primary)" : "var(--border-color)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                      <b style={{ fontSize: 13, color: "var(--text-main)" }}>{item.name}</b>
                      <span style={{ fontSize: 10, fontWeight: 800, color: "var(--text-muted)", background: "var(--bg-card-sub)", padding: "3px 7px", borderRadius: 7 }}>№ {item.code}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>{item.region} · {item.district}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    aria-pressed={isSelected}
                    style={{
                      flexShrink: 0,
                      border: isSelected ? "1px solid var(--primary)" : "1px solid var(--border-color)",
                      borderRadius: 9,
                      padding: "7px 10px",
                      background: isSelected ? "var(--primary)" : "var(--bg-card-sub)",
                      color: isSelected ? "#fff" : "var(--text-main)",
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {isSelected ? label("Tanlandi ✓", "Выбрано ✓", "Selected ✓") : label("Tanlash", "Выбрать", "Select")}
                  </button>
                </div>
                <div style={{ fontSize: 12, lineHeight: 1.45, marginTop: 8, color: "var(--text-main)" }}>{item.address}</div>
                {item.landmark ? <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>📍 {item.landmark}</div> : null}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "5px 8px", marginTop: 9, fontSize: 10.5, color: "var(--text-muted)" }}>
                  <span>Du–Ju: {item.hours.weekdays}</span>
                  <span>Shanba: {item.hours.saturday}</span>
                  <span>Yakshanba: {item.hours.sunday}</span>
                  <span>Tushlik: {item.hours.lunch}</span>
                  <span>☎ {item.phone}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {otherResults.length > visibleCount && (
        <button
          type="button"
          onClick={() => setVisibleCount((count) => count + 20)}
          style={{ width: "100%", marginTop: 10, padding: 10, borderRadius: 11, border: "1px solid var(--border-color)", background: "var(--bg-card-sub)", color: "var(--text-main)", fontSize: 12, fontWeight: 750, cursor: "pointer" }}
        >
          {isRu
            ? `Показать ещё ${Math.min(20, otherResults.length - visibleCount)} отделений`
            : isEn
              ? `Show ${Math.min(20, otherResults.length - visibleCount)} more branches`
              : `Yana ${Math.min(20, otherResults.length - visibleCount)} ta filialni ko‘rsatish`}
        </button>
      )}
      </>
      )}
      </div>
      <p style={{ margin: "12px 0 0", fontSize: 10.5, lineHeight: 1.45, color: "var(--text-muted)" }}>
        {label("Ma’lumotlar BTS filiallari ro‘yxatidagi asl manzil, kod va ish vaqtlari asosida. Aloqa markazi:", "Данные взяты из исходного списка отделений BTS. Контакт-центр:", "Branch codes, addresses and hours are taken from the supplied BTS directory. Contact center:")} <b>1230</b>
      </p>
    </section>
  );
};
