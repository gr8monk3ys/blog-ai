/**
 * One line per step of the purchase test, PASSED, FAILED or SKIPPED, then a
 * summary. The steps run in order, so a failure skips the ones after it.
 */
import type { FullResult, Reporter, TestCase, TestError, TestResult } from '@playwright/test/reporter'

export default class PurchaseReporter implements Reporter {
  private passed = 0
  private failed = 0
  private skipped = 0

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === 'passed') {
      this.passed += 1
      console.log(`PASSED   ${test.title}`)
    } else if (result.status === 'skipped') {
      this.skipped += 1
      console.log(`SKIPPED  ${test.title} (an earlier step failed)`)
    } else {
      this.failed += 1
      const reason = (result.error?.message ?? result.status).split('\n')[0]
      console.log(`FAILED   ${test.title}\n         ${reason}`)
    }
  }

  onError(error: TestError): void {
    this.failed += 1
    console.log(`FAILED   setup\n         ${(error.message ?? 'unknown error').split('\n')[0]}`)
  }

  onEnd(result: FullResult): void {
    const ok = result.status === 'passed' && this.passed > 0 && this.failed === 0 && this.skipped === 0
    console.log(
      `\n${this.passed} passed, ${this.failed} failed, ${this.skipped} skipped` +
        `\nPURCHASE TEST ${ok ? 'PASSED' : 'FAILED'}`,
    )
  }

  printsToStdio(): boolean {
    return true
  }
}
