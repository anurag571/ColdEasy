import React from 'react';

type PhotoHeroProps = {
  name: string;
  alt: string;
  width: number;
  height: number;
  sectionClassName: string;
  imageClassName: string;
  scrimClassName: string;
  glowClassName: string;
  edgeClassName?: string;
  children: React.ReactNode;
};

export function PhotoHero({
  name,
  alt,
  width,
  height,
  sectionClassName,
  imageClassName,
  scrimClassName,
  glowClassName,
  edgeClassName,
  children,
}: PhotoHeroProps) {
  const base = `/images/${name}/${name}-hero`;
  return (
    <section className={`relative overflow-hidden ${sectionClassName}`}>
      <picture className="pointer-events-none absolute inset-0 z-0 block">
        <source
          type="image/webp"
          srcSet={`${base}-960.webp 960w, ${base}-1600.webp 1600w, ${base}-2560.webp 2560w`}
          sizes="100vw"
        />
        <img
          src={`${base}-1600.jpg`}
          alt={alt}
          width={width}
          height={height}
          fetchPriority="high"
          decoding="async"
          className={`h-full w-full object-cover ${imageClassName}`}
        />
      </picture>
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-0 ${scrimClassName}`} />
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-0 ${glowClassName}`} />
      {edgeClassName ? (
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-0 ${edgeClassName}`} />
      ) : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-20 bg-gradient-to-b from-transparent to-cream"
      />
      <div className="relative z-10">{children}</div>
    </section>
  );
}
