/** PostgREST returns at most 1000 rows per request (Supabase max_rows). */
export const API_PAGE_SIZE = 1000;

type Page<T> = { data: T[] | null; error: { message: string } | null };

/** Reads every row by requesting successive pages until one comes back short. */
export async function readAllPages<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  size = API_PAGE_SIZE,
): Promise<Page<T>> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const result = await page(from, from + size - 1);
    if (result.error) return { data: null, error: result.error };
    const batch = result.data ?? [];
    rows.push(...batch);
    if (batch.length < size) return { data: rows, error: null };
  }
}
