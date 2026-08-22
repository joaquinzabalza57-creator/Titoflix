"use client";

export function HeroSkeleton() {
  return (
    <div className="relative h-[80vh] md:h-[90vh] w-full flex items-center animate-pulse">
      <div className="absolute inset-0 bg-muted" />
      <div className="relative z-10 px-4 md:px-8 lg:px-16 max-w-3xl space-y-4">
        <div className="h-6 w-24 bg-muted-foreground/20 rounded" />
        <div className="h-16 md:h-24 w-64 bg-muted-foreground/20 rounded" />
        <div className="h-4 w-80 bg-muted-foreground/20 rounded" />
        <div className="h-4 w-60 bg-muted-foreground/20 rounded" />
        <div className="flex gap-4 pt-4">
          <div className="h-12 w-32 bg-muted-foreground/20 rounded-lg" />
          <div className="h-12 w-32 bg-muted-foreground/20 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
