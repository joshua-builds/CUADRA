import { createBrowserRouter } from 'react-router-dom';

import About from './app/About';
import AgreementLive from './app/AgreementLive';
import Confirm from './app/Confirm';
import ConfirmFromLink from './app/ConfirmFromLink';
import Consent from './app/Consent';
import History from './app/History';
import Home from './app/Home';
import Invite from './app/Invite';
import NewRecord from './app/NewRecord';
import NotFound from './app/NotFound';
import Recording from './app/Recording';
import Review from './app/Review';
import Welcome from './app/Welcome';

/**
 * Route map for Cuadra.
 *
 * The creator path is deliberately longer than the counterpart path: the person
 * who starts the agreement does the work, the other side only taps once.
 * See .kiro/steering/product-rules.md (asymmetric friction).
 */
export const router = createBrowserRouter([
  { path: '/', element: <Welcome /> },
  { path: '/inicio', element: <Home /> },

  // Creator path
  { path: '/nuevo', element: <NewRecord /> },
  { path: '/nuevo/:agreementId/consentimiento', element: <Consent /> },
  { path: '/nuevo/:agreementId/grabar', element: <Recording /> },
  { path: '/nuevo/revisar', element: <Review /> },
  { path: '/nuevo/:agreementId/revisar', element: <Review /> },
  { path: '/nuevo/:agreementId/confirmar', element: <Confirm /> },
  { path: '/nuevo/:agreementId/invitar', element: <Invite /> },

  // Counterpart path: one tap, no account, reached from a WhatsApp link
  { path: '/c/:inviteToken', element: <ConfirmFromLink /> },

  // Live agreement: stages, simulated payments, timeline
  { path: '/acuerdo/:agreementId', element: <AgreementLive /> },
  { path: '/acuerdo/:agreementId/historial', element: <History /> },

  { path: '/acerca', element: <About /> },
  { path: '*', element: <NotFound /> },
]);