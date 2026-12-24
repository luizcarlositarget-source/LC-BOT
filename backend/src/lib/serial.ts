const chain = new Map<string, Promise<unknown>>();

/** Executa uma tarefa por vez para cada chave, na ordem de chegada. */
export function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (chain.get(key) ?? Promise.resolve()).catch(() => undefined).then(fn);
  chain.set(key, run);
  const clear = () => { if (chain.get(key) === run) chain.delete(key); };
  run.then(clear, clear);
  return run;
}

/** Espera terminar o que está em andamento (usado ao desligar). */
export async function idle() {
  while (chain.size) await Promise.allSettled([...chain.values()]);
}
