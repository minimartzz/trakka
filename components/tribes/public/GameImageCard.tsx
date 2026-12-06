import { cn } from "@/lib/utils";
import Image from "next/image";

// Darkened so white text keeps its contrast over any box art
export const GameImageLayer: React.FC<{
  image: string | null;
  sizes: string;
}> = ({ image, sizes }) => (
  <>
    {image && <Image src={image} alt="" fill sizes={sizes} className="object-cover" />}
    <div aria-hidden className="absolute inset-0 bg-black/65" />
  </>
);

// Card over a game's image: text top left, the value bottom right
export const GameImageCard: React.FC<{
  title: string;
  image: string | null;
  sizes: string;
  className?: string;
  children: React.ReactNode;
}> = ({ title, image, sizes, className, children }) => (
  <section
    className={cn(
      "relative isolate flex min-w-0 flex-col overflow-hidden rounded-xl bg-[oklch(20.44%_0.0215_263.92)] p-4 text-white",
      className,
    )}
  >
    <div className="absolute inset-0 -z-10">
      <GameImageLayer image={image} sizes={sizes} />
    </div>
    <h2 className="text-sm font-semibold text-white/80">{title}</h2>
    {children}
  </section>
);
