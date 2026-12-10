export const Skeleton = ({ className = '' }) => (
  <div className={`animate-pulse rounded-lg bg-gray-200 ${className}`}></div>
);

export const ListingSkeleton = () => (
  <div className="card p-0">
    <div className="h-64 bg-gray-200" />
    <div className="p-5 space-y-4">
      <div className="h-4 bg-gray-200 w-3/4" />
      <div className="flex gap-2">
        <div className="h-4 bg-gray-200 w-1/3" />
        <div className="h-4 bg-gray-200 w-1/3" />
        <div className="h-4 bg-gray-200 w-1/3" />
      </div>
    </div>
  </div>
);