import { useState } from 'react';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { checkIn } from '../api/api.js';

export default function Staff() {
  const [eventId, setEventId] = useState('');
  const [ticketToken, setTicketToken] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const result = await checkIn({ eventId, ticketToken: ticketToken.trim() });
      setMessage(`Admit ${result.reference}. Checked in at ${new Date(result.checkedInAt).toLocaleString()}.`);
      setTicketToken('');
    } catch (requestError) {
      setMessage(requestError.message);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h4" component="h1">
        Check-in
      </Typography>
      <Typography color="text.secondary">
        Scan a ticket with a QR scanner or paste its code. Enter the event ID to ensure the ticket belongs here.
      </Typography>
      <Stack component="form" onSubmit={handleSubmit} spacing={2} sx={{ maxWidth: 560 }}>
        <TextField
          label="Event ID"
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          required
        />
        <TextField
          label="Ticket code"
          value={ticketToken}
          onChange={(e) => setTicketToken(e.target.value)}
          multiline
          minRows={3}
          required
        />
        <Button type="submit" variant="contained" disabled={busy}>
          {busy ? 'Checking…' : 'Check in ticket'}
        </Button>
      </Stack>
      {message && <Alert severity={error ? 'error' : 'success'} role="status">{message}</Alert>}
    </Stack>
  );
}
