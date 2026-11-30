import { initials } from '../api';

export default function Avatar({ name, url, size = 38 }: { name: string; url?: string | null; size?: number }) {
  return (
    <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.34 }}>
      {url ? <img src={url} alt="" /> : initials(name)}
    </div>
  );
}
