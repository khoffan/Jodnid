import { useEffect, useState } from "react";

// ค่า matchMedia ที่อัปเดตตามจอ (หมุนจอ / ย่อขยายหน้าต่าง) — ไม่ใช่อ่านครั้งเดียวตอน render
export const useMediaQuery = (query) => {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
};
