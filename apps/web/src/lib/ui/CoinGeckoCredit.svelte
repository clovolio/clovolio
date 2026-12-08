<script lang="ts">
  /**
   * Credit for crypto prices from the CoinGecko API, shown next to where those prices appear
   * (as CoinGecko's attribution guide asks). Text only: no third-party logo or request.
   */
  import { m } from '../i18n.ts';
</script>

<p class="credit">
  {m.coingecko_credit()}
  <a href="https://www.coingecko.com" target="_blank" rel="noopener noreferrer">CoinGecko</a>
</p>

<style>
  .credit {
    margin: 0;
    font-size: 12px;
    color: var(--text-3);
  }
  a {
    color: var(--ink);
    font-weight: 600;
  }
</style>
