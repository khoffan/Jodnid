import Link from "next/link";
import React from "react";

// เว็บแอปที่ผู้ใช้จดรายการจริง (login ด้วยบัญชี LINE ครั้งเดียว)
export const APP_URL = "https://jodnid.vercel.app";

interface ButtonProps {
  children: React.ReactNode;
  variant?: "primary" | "secondary";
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
  const baseStyles = "inline-flex items-center justify-center font-bold transition-all active:scale-95 rounded-2xl";

  const variants = {
    primary: "bg-primary text-on-primary shadow-lg shadow-primary-soft-strong hover:bg-primary-deep",
    secondary: "bg-gray-100 text-gray-700 hover:bg-gray-200",
  };

  const sizes = {
    sm: "px-4 py-2 text-sm",
    md: "px-6 py-3 text-base",
    lg: "px-8 py-4 text-lg md:text-xl",
  };

  return (
    <Link href={navigate} className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}>
      {children}
    </Link>
  );
};

export default Button;
