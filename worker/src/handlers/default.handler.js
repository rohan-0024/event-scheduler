// ============================================
// ChronoQ — Default Job Handler
// ============================================
// Simulates a generic job that runs for a random duration.

/**
 * Default job handler — simulates work by sleeping.
 * @param {object} payload - Job payload
 * @param {object} job - Full job row
 * @returns {Promise<object>} Result
 */
export async function defaultHandler(payload, job) {
  const duration = payload.duration_ms || Math.floor(Math.random() * 3000) + 500;

  // Simulate work
  await new Promise((resolve) => setTimeout(resolve, duration));

  // Simulate occasional failures for testing (10% chance if not specified)
  if (payload.should_fail || (payload.fail_rate && Math.random() < payload.fail_rate)) {
    throw new Error(payload.error_message || 'Simulated job failure');
  }

  return {
    processed: true,
    duration_ms: duration,
    processed_at: new Date().toISOString(),
    message: payload.message || `Default job processed successfully`,
  };
}
