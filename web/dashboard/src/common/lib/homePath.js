// หน้าแรกหลังเปิดแอป/login: มือถือเข้าหน้าจดทันที, จอคอมเข้ารายการของฉัน
export const homePath = () => (window.matchMedia("(max-width: 767px)").matches ? "/add" : "/");
