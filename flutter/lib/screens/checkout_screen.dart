// Checkout: pilih dompet (dengan saldo) atau Virtual Account, lalu bayar.
import 'package:flutter/material.dart';

import '../api/payment_api.dart';
import '../app_state.dart';
import '../providers.dart';
import '../widgets.dart';

class CheckoutScreen extends StatefulWidget {
  const CheckoutScreen({super.key, required this.course});
  final Course course;
  @override
  State<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends State<CheckoutScreen> {
  ProviderSpec? selected;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // pilih otomatis wallet tertaut pertama yang saldonya cukup
    final s = AppScope.of(context);
    selected ??= Providers.wallets.where((w) => (s.walletOf(w)?.balance ?? -1) >= widget.course.price).firstOrNull;
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final c = widget.course;
    final sel = selected;
    final w = sel == null ? null : s.walletOf(sel);

    Widget button;
    if (sel == null) {
      button = const FilledButton(onPressed: null, child: Text('Pilih metode'));
    } else if (sel.kind == Kind.qris) {
      button = FilledButton(onPressed: s.loading ? null : () => s.pay(context, c, sel), child: const Text('Tampilkan QRIS'));
    } else if (sel.kind == Kind.va) {
      button = FilledButton(onPressed: s.loading ? null : () => s.pay(context, c, sel), child: Text('Bayar via VA ${sel.name}'));
    } else if (w?.linked != true) {
      button = FilledButton(
          style: FilledButton.styleFrom(backgroundColor: sel.color),
          onPressed: () => s.link(context, sel),
          child: Text('Hubungkan ${sel.name}'));
    } else if ((w!.balance ?? 0) < c.price) {
      button = const FilledButton(onPressed: null, child: Text('Saldo tidak cukup'));
    } else {
      button = FilledButton(onPressed: s.loading ? null : () => s.pay(context, c, sel), child: Text('Bayar dengan ${sel.name}'));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      bottomNavigationBar: Material(
        elevation: 8,
        color: Colors.white,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              Expanded(
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Total tagihan', style: TextStyle(fontSize: 12, color: Colors.grey)),
                  Text(rupiah(c.price), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 20)),
                ]),
              ),
              button,
            ]),
          ),
        ),
      ),
      body: Stack(children: [
        ListView(padding: const EdgeInsets.all(16), children: [
          SectionCard(title: 'Kelas', children: [
            Row(children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(color: rumayshoTeal, borderRadius: BorderRadius.circular(10)),
                child: const Icon(Icons.menu_book, color: Colors.white),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(c.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                  Text('${c.lessons} materi · akses selamanya', style: const TextStyle(fontSize: 12, color: Colors.grey)),
                ]),
              ),
            ]),
          ]),
          const SizedBox(height: 12),
          SectionCard(title: 'Dompet digital', children: [
            for (final p in Providers.wallets) _walletRow(s, p, c),
          ]),
          const SizedBox(height: 12),
          SectionCard(title: 'QRIS', children: [
            _MethodRow(Providers.qris, 'QRIS', 'Scan dari aplikasi bank atau e-wallet apa pun', Colors.grey, sel == Providers.qris,
                () => setState(() => selected = Providers.qris)),
          ]),
          const SizedBox(height: 12),
          SectionCard(title: 'Virtual Account', children: [
            for (final p in Providers.banks) _MethodRow(p, 'VA ${p.name}', 'Dicek otomatis setelah bayar', Colors.grey, sel == p, () => setState(() => selected = p)),
          ]),
          const SizedBox(height: 12),
          SectionCard(title: 'Rincian pembayaran', children: [
            KeyValue('Harga kelas', rupiah(c.price)),
            KeyValue('Biaya layanan', rupiah(0)),
            const Divider(),
            KeyValue('Total', rupiah(c.price), bold: true),
          ]),
          const SizedBox(height: 12),
          if (sel != null)
            Text(
                switch (sel.kind) {
                  Kind.wallet => 'PIN ${sel.name} dimasukkan di halaman ${sel.name}. Rumaysho Academy tidak pernah melihat PIN kamu.',
                  Kind.qris => 'QR berlaku 15 menit untuk satu kali bayar. Nominal sudah terisi saat dipindai.',
                  Kind.va => 'Pembayaran dicek otomatis setelah bank mengirim notifikasi. Tidak perlu unggah bukti transfer.',
                },
                style: const TextStyle(fontSize: 12, color: Colors.grey)),
        ]),
        if (s.loading) const LinearProgressIndicator(),
      ]),
    );
  }

  Widget _walletRow(AppState s, ProviderSpec p, Course c) {
    final w = s.walletOf(p);
    final (String sub, Color color) = switch (w) {
      WalletInfo(linked: true, balance: final b?) when b >= c.price => ('Saldo ${rupiah(b)}', paidColor),
      WalletInfo(linked: true, balance: final b) => ('Saldo ${rupiah(b)} · kurang ${rupiah(c.price - (b ?? 0))}', failedColor),
      _ => ('Belum terhubung · ketuk untuk menghubungkan', Colors.grey),
    };
    return _MethodRow(p, p.name, sub, color, selected == p, () => setState(() => selected = p));
  }
}

class _MethodRow extends StatelessWidget {
  const _MethodRow(this.spec, this.title, this.sub, this.subColor, this.isSelected, this.onTap);
  final ProviderSpec spec;
  final String title, sub;
  final Color subColor;
  final bool isSelected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 2),
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10), border: Border.all(color: isSelected ? spec.color : Colors.transparent)),
          child: Row(children: [
            ProviderLogo(spec),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
                Text(sub, style: TextStyle(fontSize: 12, color: subColor)),
              ]),
            ),
            Icon(isSelected ? Icons.radio_button_checked : Icons.radio_button_off, color: isSelected ? spec.color : Colors.grey),
          ]),
        ),
      );
}
