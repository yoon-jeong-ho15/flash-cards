export const timeoutMessage = '연결 시간이 초과되었습니다. 원본은 보관됩니다. 연결을 확인한 후 다시 동기화해 주세요.';

/** Rejects when work does not settle in time. The work itself keeps running. */
export async function bounded<T>(work: PromiseLike<T>, milliseconds = 20000, message = timeoutMessage): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}
