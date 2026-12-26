// แยกข้อความพิมพ์เร็ว: "ค่าข้าว 60", "60 ค่าข้าว", "+25000 โบนัส" (ขึ้นต้น + = รายรับ, "เงินเดือน" = รายรับเสมอ)
// บรรทัดเดียวมีหลายรายการต่อกันได้เช่น "ค่าข้าว 110 ชาเย็น 35 ค่าน้ำ 38"
// shortcut: ชื่อที่มีตัวเลขคั่นกลาง ("ข้าว 2 จาน 100") จะถูกแยกเป็น 2 รายการ — ถ้าเจอบ่อยค่อยส่งให้ LLM ฝั่ง backend แยกแทน
const AMOUNT = "฿?([\\d,]+(?:\\.\\d{1,2})?)\\s*(?:บาท|฿)?";
const AMOUNT_FIRST = new RegExp(`^${AMOUNT}\\s+(.+)$`);
// ชื่อ (สั้นสุด) ตามด้วยยอด แล้วต้องจบด้วยช่องว่างหรือท้ายบรรทัด
const PAIR = new RegExp(`(\\S.*?)\\s+${AMOUNT}(?=\\s|$)`, "g");

const toAmount = (text) => parseFloat(text.replace(/,/g, ""));

// ชื่อรายการที่เป็นรายรับแน่ๆ แม้ไม่ได้ขึ้นต้นด้วย "+" (LLM รู้จักแค่รายจ่าย จึงต้องจับในเครื่อง)
const INCOME_WORDS = /เงินเดือน/;
export const isIncomeName = (text) => INCOME_WORDS.test(text || "");
// บรรทัดรายรับ = ขึ้นต้น "+" หรือมีคำรายรับ → แยกในเครื่องเสมอ ไม่ส่ง LLM
export const isIncomeLine = (line) => line.startsWith("+") || INCOME_WORDS.test(line);

// คืน [{note, amount}] หรือ null ถ้ามีส่วนที่อ่านไม่ออกเหลืออยู่
const parseLine = (line) => {
  const pairs = [...line.matchAll(PAIR)];
  const leftover = line.replace(PAIR, "").trim();
  if (pairs.length > 0 && !leftover) {
    return pairs.map(([, note, amountText]) => ({ note: note.trim(), amount: toAmount(amountText) }));
  }
  const amountFirst = line.match(AMOUNT_FIRST);
  if (amountFirst) return [{ note: amountFirst[2].trim(), amount: toAmount(amountFirst[1]) }];
  return null;
};

export const parseQuickLines = (text) => {
  const items = [];
  const invalid = [];
  for (const raw of text.split("\n")) {
    let line = raw.trim().replace(/\s+/g, " ");
    if (!line) continue;
    const income = line.startsWith("+");
    if (income) line = line.slice(1).trim();

    const parsed = parseLine(line);
    if (!parsed || parsed.some((i) => !i.note || !(i.amount > 0))) {
      invalid.push(raw.trim());
      continue;
    }
    for (const i of parsed) {
      items.push({ ...i, type: income || INCOME_WORDS.test(i.note) ? "income" : "expense" });
    }
  }
  return { items, invalid };
};
