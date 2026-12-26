import React from "react";

export interface NavItem {
  label: string;
  href: string;
}

export interface FeatureItem {
  title: string;
  desc: string;
  visual: React.ReactNode;
}

export interface StepItem {
  number: string;
  title: string;
  desc: string;
}

export interface FAQItem {
  question: string;
  answer: string | React.ReactNode;
}

export interface FAQCategory {
  id: string;
  title: string;
  items: FAQItem[];
}
