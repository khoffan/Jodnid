// แยกข้อความพิมพ์เร็ว บรรทัดละรายการ: "ค่าข้าว 60", "60 ค่าข้าว", "+25000 เงินเดือน" (ขึ้นต้น + = รายรับ)
const AMOUNT = "฿?([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:บาท|฿)?";
const NAME_FIRST = new RegExp(`^(.+?)\\s+${AMOUNT}$`);
const AMOUNT_FIRST = new RegExp(`^${AMOUNT}\\s+(.+)$`);

export const parseQuickLines = (text) => {
  const items = [];
  const invalid = [];
  for (const raw of text.split("\n")) {
    let line = raw.trim().replace(/\s+/g, " ");
    if (!line) continue;
    const income = line.startsWith("+");
    if (income) line = line.slice(1).trim();

    let name;
    let amountText;
    const nameFirst = line.match(NAME_FIRST);
    const amountFirst = line.match(AMOUNT_FIRST);
    if (nameFirst) [, name, amountText] = nameFirst;
    else if (amountFirst) [, amountText, name] = amountFirst;

    const amount = parseFloat((amountText || "").replace(/,/g, ""));
    if (!name || !(amount > 0)) {
      invalid.push(raw.trim());
      continue;
    }
    items.push({ note: name.trim(), amount, type: income ? "income" : "expense" });
  }
  return { items, invalid };
};
