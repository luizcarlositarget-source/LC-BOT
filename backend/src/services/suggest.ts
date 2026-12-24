/** Sugestões de resposta sem IA: compara as palavras do cliente com as respostas rápidas da empresa. */
export interface Reply { id: number; shortcut: string; content: string; queue_id: number | null }

const STOP = new Set('para pela pelo como mais muito esse essa este esta isso aqui voce voces favor nome qual quando onde porque sobre meu minha seu sua com uma uns nao sim bom boa dia tarde noite oi ola informe verificar posso pode quero preciso gostaria enviar'.split(' '));
export const words = (s: string) => new Set(
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !STOP.has(w)).map(w => w.slice(0, 6)),
);

export function suggestReplies(text: string, replies: Reply[], queueId: number | null, max = 3) {
  const said = words(text);
  return replies
    .filter(r => r.queue_id === null || r.queue_id === queueId)
    .map(r => {
      const title = words(r.shortcut);
      let score = 0;
      for (const w of said) score += title.has(w) ? 3 : words(r.content).has(w) ? 1 : 0;
      return { r, score };
    })
    .filter(x => x.score >= 2) // uma palavra solta em comum no texto é coincidência
    .sort((a, b) => b.score - a.score || a.r.id - b.r.id)
    .slice(0, max)
    .map(x => x.r);
}
