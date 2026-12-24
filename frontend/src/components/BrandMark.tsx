import { useBrand } from '../brand';

/** Símbolo da empresa, ou o "LC" padrão. */
export default function BrandMark({ large = false }: { large?: boolean }) {
  const { symbol } = useBrand();
  const cls = `brand-mark${large ? ' lg' : ''}`;
  return symbol ? <img className={cls} src={symbol} alt="" /> : <div className={cls}>LC</div>;
}
