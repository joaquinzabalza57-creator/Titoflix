"use client";

export function ContentDetailSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      {/* Header placeholder */}
      <div className="h-16 bg-muted/30" />

      {/* Hero / poster area */}
      <div className="relative h-[50vh] md:h-[60vh]">
        <div className="absolute inset-0 bg-muted animate-pulse" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
      </div>

      {/* Content info */}
      <div className="relative -mt-32 z-10 px-4 md:px-8 lg:px-16 max-w-5xl mx-auto space-y-6">
        {/* Title and meta */}
        <div className="space-y-3">
          <div className="h-8 w-64 bg-muted rounded animate-pulse" />
          <div className="flex gap-3">
            <div className="h-4 w-16 bg-muted rounded animate-pulse" />
            <div className="h-4 w-20 bg-muted rounded animate-pulse" />
            <div className="h-4 w-12 bg-muted rounded animate-pulse" />
          </div>
        </div>

        {/* Buttons */}
        <div className="flex gap-3">
          <div className="h-12 w-32 bg-muted rounded-lg animate-pulse" />
          <div className="h-12 w-12 bg-muted rounded-lg animate-pulse" />
          <div className="h-12 w-12 bg-muted rounded-lg animate-pulse" />
        </div>

        {/* Description */}
        <div className="space-y-2 max-w-2xl">
          <div className="h-4 w-full bg-muted rounded animate-pulse" />
          <div className="h-4 w-3/4 bg-muted rounded animate-pulse" />
        </div>

        {/* Season selector / episode list placeholder */}
        <div className="space-y-4 pt-6">
          <div className="h-6 w-32 bg-muted rounded animate-pulse" />
          <div className="grid gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex gap-4 p-3 bg-muted/30 rounded-lg animate-pulse">
                <div className="w-32 h-20 bg-muted rounded flex-shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-4 w-40 bg-muted rounded" />
                  <div className="h-3 w-20 bg-muted rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
