import { cn } from "@/lib/utils";
import Image from "next/image";

const MemberAvatar: React.FC<{
  username: string;
  image: string;
  className?: string;
}> = ({ username, image, className }) => (
  <span
    className={cn(
      "relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted",
      className,
    )}
  >
    {image ? (
      <Image src={image} alt="" fill sizes="48px" className="object-cover" />
    ) : (
      <span className="text-sm font-semibold text-muted-foreground">
        {username.charAt(0).toUpperCase()}
      </span>
    )}
  </span>
);

export default MemberAvatar;
