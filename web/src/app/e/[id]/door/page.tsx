import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DoorView } from "@/components/door-view";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { SITE } from "@/config/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `Door · event #${id} · ${SITE.brand.name}`, robots: { index: false } };
}

export default async function DoorPage({ params }: Props) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) notFound();
  return (
    <div>
      <Header />
      <main className="mx-auto max-w-[1240px] px-4 py-6 pb-16 sm:px-6">
        <DoorView id={BigInt(id)} />
      </main>
      <Footer />
    </div>
  );
}
