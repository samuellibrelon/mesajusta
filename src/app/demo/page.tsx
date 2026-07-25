import type { Metadata } from "next";
import { DemoApp } from "@/features/bill-demo/components/demo-app";

export const metadata: Metadata = {
  title: "Demonstração local | MesaJusta",
  description:
    "Teste localmente como o MesaJusta poderá distribuir itens e calcular a parte de cada pessoa.",
  alternates: { canonical: "/demo" },
};

export default function DemoPage() {
  return <DemoApp />;
}
