// ============================================
// ChronoQ — Compute Job Handler
// ============================================
// Simulates CPU-bound work for demonstration purposes.

/**
 * Compute handler — simulates CPU-intensive operations.
 * @param {object} payload
 * @param {number} [payload.iterations] - Number of iterations
 * @param {string} [payload.operation] - Type of computation
 * @param {object} job - Full job row
 * @returns {Promise<object>} Computation result
 */
export async function computeHandler(payload, job) {
  const iterations = payload.iterations || 1_000_000;
  const operation = payload.operation || 'fibonacci';

  const startTime = Date.now();
  let result;

  switch (operation) {
    case 'fibonacci': {
      // Calculate fibonacci-like sum
      let a = 0, b = 1;
      for (let i = 0; i < Math.min(iterations, 10_000_000); i++) {
        [a, b] = [b, (a + b) % 1_000_000_007]; // Modular to prevent overflow
      }
      result = { value: b, iterations };
      break;
    }
    case 'prime_check': {
      // Count primes up to N using trial division
      const n = Math.min(iterations, 100_000);
      let count = 0;
      for (let i = 2; i <= n; i++) {
        let isPrime = true;
        for (let j = 2; j <= Math.sqrt(i); j++) {
          if (i % j === 0) { isPrime = false; break; }
        }
        if (isPrime) count++;
      }
      result = { prime_count: count, checked_up_to: n };
      break;
    }
    case 'hash': {
      // Simulate hash-like computation
      let hash = 0;
      for (let i = 0; i < Math.min(iterations, 5_000_000); i++) {
        hash = ((hash << 5) - hash + i) | 0;
      }
      result = { hash, iterations };
      break;
    }
    default:
      // Simple delay
      await new Promise((r) => setTimeout(r, Math.min(iterations, 10000)));
      result = { message: 'Default compute completed', iterations };
  }

  const duration = Date.now() - startTime;

  return {
    operation,
    result,
    computation_time_ms: duration,
    processed_at: new Date().toISOString(),
  };
}
