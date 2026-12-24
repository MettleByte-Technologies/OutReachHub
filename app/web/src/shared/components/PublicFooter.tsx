import { Link } from 'react-router-dom';

export function InfoFooter() {
  return (
    <footer
      style={{
        borderTop: '1px solid var(--line)',
        marginTop: '40px',
        padding: '24px 20px',
        textAlign: 'center',
        fontSize: '13px',
        color: 'var(--mute)',
      }}
    >
      &copy; 2026 MettleByte Technologies &nbsp;&middot;&nbsp;{' '}
      <Link to="/terms" style={{ color: 'var(--brand)', fontWeight: 600 }}>
        Terms of Use
      </Link>
      {' '}&nbsp;&middot;&nbsp;{' '}
      <Link to="/privacy" style={{ color: 'var(--brand)', fontWeight: 600 }}>
        Privacy Policy
      </Link>
      {' '}&nbsp;&middot;&nbsp;{' '}
      <Link to="/faq" style={{ color: 'var(--brand)', fontWeight: 600 }}>
        FAQ
      </Link>
    </footer>
  );
}
