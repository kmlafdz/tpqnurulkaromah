import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export default function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    // Reset scroll position to top-left of the viewport
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant' // 'instant' or 'auto' to avoid visible smooth scroll delay on page transition
    });
  }, [pathname]);

  return null;
}
