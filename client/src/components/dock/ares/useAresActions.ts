import { useCallback } from 'react'
import { useAresStore } from '../../../stores/aresStore'
import { appConfirm } from '../../common/confirmDialog'
import { useGridLock, aresLock } from '../../../grid/gridLock'

// [b489] Logica butoanelor ARES, MUTATA neschimbata din SafetyCol.tsx si WalletCol.tsx, ca antetul
// ARES PRIME (imaginea operatorului) si coloanele vechi sa foloseasca EXACT aceleasi confirmari si
// aceleasi apeluri catre server. Nu schimba textele sau ordinea fara sa schimbi in ambele locuri.

export function useAresSafetyActions() {
  const realOptIn = useAresStore((s) => s.realOptIn)
  const killSwitch = useAresStore((s) => s.killSwitch)
  const aresActive = useAresStore((s) => s.aresActive)
  const setRealOptIn = useAresStore((s) => s.setRealOptIn)
  const setKillSwitch = useAresStore((s) => s.setKillSwitch)
  const setAresActive = useAresStore((s) => s.setAresActive)

  // [b511] LACAT Zeus Grid: cu un grid pornit pe cont, ARES ON arata lacat si explica (serverul refuza oricum)
  const gridState = useGridLock()
  const lock = !aresActive ? aresLock(gridState) : null
  const gridLocked = !!lock

  const toggleActive = useCallback(async () => {
    if (!aresActive && lock) {
      await appConfirm({ title: lock.title, body: lock.body, tone: 'info', confirmLabel: 'OK', cancelLabel: 'Close' })
      return
    }
    if (aresActive) {
      const { confirmed } = await appConfirm({
        title: 'Turn ARES OFF?', tone: 'info', confirmLabel: 'TURN OFF',
        body: 'ARES will stop trading this account. AutoTrade / Brain / ML become available again.',
      })
      if (confirmed) setAresActive(false)
      return
    }
    const { confirmed } = await appConfirm({
      title: 'Activate ARES', tone: 'info', confirmLabel: 'ACTIVATE ARES',
      body: 'While ARES is ON, only ARES trades this account.\n\nAutoTrade / Brain / ML are STOPPED and will NOT open positions — so the two engines never open conflicting positions on the same symbol.\n\nAutoTrade is turned OFF now and cannot be re-enabled until you turn ARES OFF.',
    })
    if (confirmed) setAresActive(true)
  }, [aresActive, setAresActive, lock])

  const toggleOptIn = useCallback(async () => {
    if (realOptIn) {
      const { confirmed } = await appConfirm({
        title: 'Disable REAL trading?', tone: 'normal', confirmLabel: 'DISABLE REAL',
        body: 'ARES will no longer trade your REAL exchange account.',
      })
      if (confirmed) setRealOptIn(false, false)
      return
    }
    const { confirmed } = await appConfirm({
      title: 'Enable REAL trading', tone: 'danger', confirmLabel: 'ENABLE REAL MONEY',
      body: 'ARES will open and close trades on your REAL exchange account WITHOUT asking each time, using its safety caps:\n  • max 2% of balance per trade\n  • max 5x leverage\n  • 6% daily-loss stop\n\nYou can stop it any time with the KILL button.',
    })
    if (confirmed) setRealOptIn(true, true)
  }, [realOptIn, setRealOptIn])

  const toggleKill = useCallback(async () => {
    if (killSwitch) { setKillSwitch(false); return } // re-enabling needs no confirm
    const { confirmed } = await appConfirm({
      title: '⛔ EMERGENCY KILL', tone: 'danger', confirmLabel: 'KILL ARES NOW',
      body: 'Hard-stop ARES immediately. It will place no new trades until you re-enable it. This persists across restarts.',
    })
    if (confirmed) setKillSwitch(true)
  }, [killSwitch, setKillSwitch])

  return { realOptIn, killSwitch, aresActive, toggleActive, toggleOptIn, toggleKill, gridLocked }
}

export function useAresWalletActions() {
  const wallet = useAresStore((s) => s.ui.wallet)
  const fundWallet = useAresStore((s) => s.fundWallet)
  const withdrawWallet = useAresStore((s) => s.withdrawWallet)
  const realBalance = useAresStore((s) => s.realBalance)
  const onReal = realBalance > 0 // live exchange balance known → ARES trades real money

  const addFunds = useCallback(async () => {
    const { confirmed, amount } = await appConfirm({
      title: 'Add funds to ARES', tone: 'info', confirmLabel: 'ADD FUNDS',
      body: onReal
        ? 'On a REAL account ARES trades your live exchange balance directly — this virtual amount is for testnet/demo tracking.'
        : 'Add virtual funds to the ARES wallet (testnet / demo).',
      amount: { label: 'Amount ($)', placeholder: 'e.g. 50' },
    })
    if (confirmed && amount && amount > 0) fundWallet(amount)
  }, [fundWallet, onReal])

  const withdrawFunds = useCallback(async () => {
    const { confirmed, amount } = await appConfirm({
      title: 'Withdraw from ARES', tone: 'normal', confirmLabel: 'WITHDRAW',
      body: 'Withdraw funds from the ARES wallet. Blocked while a position is open or an entry is in progress.',
      amount: { label: 'Amount ($)', placeholder: 'e.g. 50' },
    })
    if (confirmed && amount && amount > 0) withdrawWallet(amount)
  }, [withdrawWallet])

  return { wallet, realBalance, onReal, addFunds, withdrawFunds, wdDisabled: !wallet.withdrawEnabled }
}
