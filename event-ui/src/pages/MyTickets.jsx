import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { QRCodeSVG } from 'qrcode.react';
import { useMyBookings } from '../hooks/useMyBookings.js';
import { formatCountdown, formatDate, formatMoney } from '../lib/format.js';
import { useCountdown } from '../hooks/useCountdown.js';
import { acceptWaitlistOffer, cancelBooking, listWaitlistOffers, previewCancellation } from '../api/api.js';

const STATUS_COLOR = { paid: 'success', checked_in: 'success', pending: 'warning', cancelled: 'default', refunded: 'default' };

function WaitlistOffer({ offer, onAccept }) {
  const seconds = useCountdown(offer.expiresAt);
  return (
    <Alert
      severity="warning"
      action={
        <Button color="inherit" disabled={seconds === 0} onClick={() => onAccept(offer.id)}>
          Accept
        </Button>
      }
    >
      Seat offer expires in {formatCountdown(seconds)}.
    </Alert>
  );
}

export default function MyTickets() {
  const { bookings, status, error } = useMyBookings();
  const [offers, setOffers] = useState([]);
  const [offersError, setOffersError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [preview, setPreview] = useState({});
  const [busyReference, setBusyReference] = useState('');

  useEffect(() => {
    listWaitlistOffers()
      .then((data) => setOffers(data.offers))
      .catch((requestError) => setOffersError(requestError.message));
  }, []);

  async function showPreview(reference) {
    try {
      const result = await previewCancellation(reference);
      setPreview((current) => ({ ...current, [reference]: result }));
    } catch (err) {
      setActionMessage(err.message);
    }
  }

  async function cancel(reference) {
    setBusyReference(reference);
    try {
      await cancelBooking(reference);
      setActionMessage(`Booking ${reference} was cancelled.`);
      window.location.reload();
    } catch (err) {
      setActionMessage(err.message);
    } finally {
      setBusyReference('');
    }
  }

  async function acceptOffer(id) {
    try {
      await acceptWaitlistOffer(id);
      setActionMessage('Waitlist offer accepted. Pay from your pending booking.');
      window.location.reload();
    } catch (err) {
      setActionMessage(err.message);
    }
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4" component="h1">
        My tickets
      </Typography>

      {status === 'loading' && <Typography role="status">Loading your tickets…</Typography>}
      {status === 'error' && <Alert severity="error">Could not load your tickets. {error}</Alert>}
      {offersError && <Alert severity="error">Could not load waitlist offers. {offersError}</Alert>}
      {actionMessage && <Alert severity="info">{actionMessage}</Alert>}
      {offers.map((offer) => <WaitlistOffer key={offer.id} offer={offer} onAccept={acceptOffer} />)}
      {status === 'empty' && (
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Typography role="status">You have no tickets yet.</Typography>
          <Button component={RouterLink} to="/" variant="contained">
            Find an event
          </Button>
        </Stack>
      )}

      {status === 'ready' && (
        <Stack component="ul" spacing={2} sx={{ listStyle: 'none', p: 0, m: 0 }}>
          {bookings.map((b) => (
            <Paper key={b.reference} component="li" variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <Typography variant="h6" component="h2">
                    {b.event.title}
                  </Typography>
                  <Typography color="text.secondary">
                    {b.event.venue}, {b.event.city} · {formatDate(b.event.startsAt)}
                  </Typography>
                  <Typography sx={{ mt: 1 }}>
                    {b.quantity} × {b.tierName} · {formatMoney(b.amountCents)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Reference <strong>{b.reference}</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Event ID: {b.eventId}
                  </Typography>
                  {b.status === 'paid' && b.ticketToken && (
                    <Stack spacing={1} sx={{ mt: 2, alignItems: 'flex-start' }}>
                      <Typography variant="subtitle2">Entry QR code</Typography>
                      <QRCodeSVG value={b.ticketToken} size={180} level="M" />
                    </Stack>
                  )}
                </div>
                <Chip label={b.status} color={STATUS_COLOR[b.status] ?? 'default'} size="small" />
              </Stack>
              {(b.status === 'pending' || b.status === 'paid') && (
                <Stack direction="row" spacing={1} sx={{ mt: 2, alignItems: 'center' }}>
                  <Button size="small" variant="outlined" onClick={() => showPreview(b.reference)}>
                    Preview cancellation
                  </Button>
                  {preview[b.reference] && (
                    <Typography variant="body2">
                      Refund: {formatMoney(preview[b.reference].refundCents)}
                    </Typography>
                  )}
                  {preview[b.reference] && (
                    <Button
                      size="small"
                      color="error"
                      variant="contained"
                      disabled={busyReference === b.reference}
                      onClick={() => cancel(b.reference)}
                    >
                      Confirm cancel
                    </Button>
                  )}
                </Stack>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
