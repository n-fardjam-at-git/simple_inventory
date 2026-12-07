import Image from "next/image";

/** The empty details pane. The picture fills the box, and the prompt stays at the top. */
export function EmptyDetails({
  src,
  label,
  bleed = "-m-3",
}: {
  src: string;
  label: string;
  /** Cancels the pane padding so the picture meets the border. */
  bleed?: string;
}) {
  return (
    <div className={`relative min-h-0 flex-1 overflow-hidden ${bleed}`}>
      <Image src={src} alt="" fill className="object-cover" sizes="50vw" />
      <p className="relative px-4 pt-3 text-sm font-medium text-stone-800">{label}</p>
    </div>
  );
}
