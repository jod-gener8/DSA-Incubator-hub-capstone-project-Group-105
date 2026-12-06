# Build 8 Debugging Exercise

## Summary

I debugged two integration bugs found while completing Build 8:

1. Build 8 API paths were nested incorrectly in the OpenAPI document.
2. The React `MyTickets` refund-preview handler used `await` in a state-setter callback.

## Bug 1: malformed OpenAPI paths

### Symptom

`npm test` reported that cancel-preview and waitlist paths were not siblings of the existing API paths. The OpenAPI test saw entries such as:

```text
/API/BOOKINGS/{REFERENCE}/CANCEL-PREVIEW /api/bookings/{reference}/cancel
```

instead of separate documented routes.

### Investigation

I inspected [src/http/openapi.js](/C:/Users/USER/das-2026-capstone-project/src/http/openapi.js) and [test/openapi.test.js](/C:/Users/USER/das-2026-capstone-project/test/openapi.test.js). The new route objects had been inserted inside the method object for `/api/bookings/{reference}/cancel`.

### Hypothesis

The OpenAPI document was using JavaScript object nesting for the new paths instead of placing each path at the top level of `openApiDocument.paths`.

### Fix

I moved the cancel-preview, waitlist join, waitlist offer list and waitlist accept definitions so each one was a separate top-level key in `openApiDocument.paths`.

### Verification

The OpenAPI tests were rerun. Both “documents only routes that exist” and “documents every API route” passed.

## Bug 2: React refund preview

### Symptom

The frontend build failed in [MyTickets.jsx](/C:/Users/USER/das-2026-capstone-project/event-ui/src/pages/MyTickets.jsx):

```text
"await" can only be used inside an "async" function
```

### Investigation

The `showPreview` function was marked `async`, but the code placed `await previewCancellation(reference)` inside the callback passed to `setPreview`.

The JavaScript parser treats that callback as a separate function and does not inherit `async` from `showPreview`.

### Hypothesis

The API result should be awaited before calling the React state setter.

### Fix

I changed `showPreview` to:

```javascript
const result = await previewCancellation(reference);
setPreview((current) => ({ ...current, [reference]: result }));
```

### Verification

The React production build was rerun and completed successfully.

## Bug 3: waitlist test joined while seats remained

### Symptom

A Build 8 handoff test received `NOT_SOLD_OUT` when attempting to join the waitlist.

### Investigation

The test setup left one seat available. The implementation correctly returned `NOT_SOLD_OUT`, so the test setup—not the service—was wrong.

### Fix

I released the sold seat after joining the waitlist entries, matching the acceptance criterion that a waitlist can only be joined for a sold-out tier.

### Verification

The “passes an expired offer to the next person” test passed and identified the first and second people correctly.

## Bug 4: payment and maintenance race

### Symptom

A final code review identified that a payment could finish after the maintenance job cancelled its unpaid hold.

### Investigation

`pay` updated a booking after the mock payment returned, even if maintenance had already changed the booking to `cancelled`.

### Fix

I added `payBookingIfPending`, a compare-and-set update that changes `pending` to `paid` only if the booking is still pending. If the transition loses, a completed payment is refunded and the API returns `BOOKING_EXPIRED`.

## Bug 5: duplicate waitlist offer

### Symptom

A second seat release could try to offer the same person twice.

### Fix

`offerNext` now skips candidates who already have a pending offer and only reserves the seat after a person is selected. The offer insert is wrapped so a failed insert releases the reserved seat.

## Debugging Method

For each bug, I followed this process:

1. Run the smallest failing test or build command.
2. Read the exact error and the relevant code.
3. Form a concrete hypothesis.
4. Change only the suspected root cause.
5. Rerun the smallest check.
6. Rerun the complete suite and frontend build.

## Final Verification

- Backend suite: 200 tests passing.
- Targeted OpenAPI test: passing.
- React production build: passing.
