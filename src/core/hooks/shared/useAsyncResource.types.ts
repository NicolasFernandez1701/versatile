export interface AsyncResourceOptions {
  /** defaults documented in the hook */
  enabled?: boolean;
  onError?: (error: Error) => void;
  refetchOnVisible?: boolean;
}

export interface RefetchOptions {
  silent?: boolean;
}

export interface AsyncResourceResult<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  refetch: (options?: RefetchOptions) => Promise<void>;
}

export interface PendingRefetch {
  resolve: () => void;
  request: number | null;
}
