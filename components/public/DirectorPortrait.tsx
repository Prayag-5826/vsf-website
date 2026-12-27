import Image from 'next/image';

export function DirectorPortrait() {
  return (
    <div className="relative h-[320px] w-full overflow-hidden rounded-xl bg-slate-200">
      <Image
        src="/assets/img/team/director-anil-dhariwal.webp"
        alt="Anil Dhariwal, Managing Director of Vidhya Security Force"
        fill
        sizes="280px"
        className="object-cover object-top"
      />
    </div>
  );
}
