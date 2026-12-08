import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventView } from "@/components/event-view";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { SITE } from "@/config/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `Event #${id} · ${SITE.brand.name}`, description: "Tickets on Elysium: the money is held until the event happens, and refunded if it's cancelled." };
}

export default async function EventPage({ params }: Props) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) notFound();
  return (
    <div>
      <Header />
      <main className="mx-auto max-w-[1240px] px-4 py-6 pb-16 sm:px-6">
        <EventView id={BigInt(id)} />
      </main>
      <Footer />
    </div>
  );
}
