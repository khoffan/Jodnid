import Link from "next/link";
import React from "react";

// เว็บแอปที่ผู้ใช้จดรายการจริง (login ด้วยบัญชี LINE ครั้งเดียว)
export const APP_URL = "https://jodnid.vercel.app";

interface ButtonProps {
  children: React.ReactNode;
  variant?: "primary" | "dark" | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  navigate?: string;
}

const Button: React.FC<ButtonProps> = ({
  children,
  variant = "primary",
  size = "md",
  className = "",
  navigate = APP_URL,
}) => {
  const baseStyles =
    "inline-flex items-center justify-center gap-2.5 font-semibold transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink";

  const variants = {
    primary: "bg-primary text-forest hover:bg-primary-deep",
    dark: "bg-forest text-white hover:bg-forest-line",
    outline: "bg-white text-forest border border-hairline-strong hover:border-forest",
  };

  // ทุกขนาดสูงอย่างน้อย 44px ให้แตะบนมือถือได้ง่าย
  const sizes = {
    sm: "min-h-11 px-4 text-[15px] rounded-[10px]",
    md: "min-h-12 px-[22px] text-base rounded-[10px]",
    lg: "min-h-14 px-7 text-lg rounded-xl",
  };

  return (
    <Link href={navigate} className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}>
      {children}
    </Link>
  );
};

export default Button;
