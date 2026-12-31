import { createRoot } from 'react-dom/client';
import DemoPage from './pages/DemoPage';
import './components/layout/banking-layout.css';
import './index.css';
import './fintrack-refresh.css';

document.title = 'FinTrack · Demo';
document.documentElement.classList.toggle('dark', localStorage.getItem('ft-theme') === 'dark');
createRoot(document.getElementById('root')).render(<DemoPage />);
