import { NavLink } from 'react-router-dom';

export default function LiveTabs() {
  return (
    <div className="seg" role="group" aria-label="Período">
      <NavLink to="/live">Agora</NavLink>
      <NavLink to="/reports">Relatório</NavLink>
    </div>
  );
}
