// Struk: menunggu status akhir dari backend, lalu menampilkan hasil dan sisa saldo wallet.
import 'dart:async';

import 'package:flutter/material.dart';

import '../api/payment_api.dart';
import '../app_state.dart';
import '../providers.dart';
import '../widgets.dart';

class ReceiptScreen extends StatefulWidget {
  const ReceiptScreen({super.key, required this.orderId});
  final String orderId;
  @override
  State<ReceiptScreen> createState() => _ReceiptScreenState();
}

class _ReceiptScreenState extends State<ReceiptScreen> {
  Order? o;
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _check());
    _poll = Timer.periodic(const Duration(seconds: 2), (_) => _check());
  }

  Future<void> _check() async {
    final s = AppScope.of(context);
    try {
      final n = await s.api.order(widget.orderId);
      if (!mounted) return;
      setState(() => o = n);
      if (n.status != 'PENDING') {
        _poll?.cancel();
        await s.refresh(); // saldo terbaru + riwayat
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final o = this.o;
    if (o == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    final spec = Providers.byMethod(o.method);
    final paid = o.status == 'PAID';
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(20), children: [
          const SizedBox(height: 24),
          Center(
            child: switch (o.status) {
              'PAID' => const Icon(Icons.check_circle, color: paidColor, size: 84),
              'FAILED' => const Icon(Icons.cancel, color: failedColor, size: 84),
              _ => SizedBox(width: 64, height: 64, child: CircularProgressIndicator(color: spec.color)),
            },
          ),
          const SizedBox(height: 12),
          Text(
              switch (o.status) { 'PAID' => 'Pembayaran berhasil', 'FAILED' => 'Pembayaran gagal', _ => 'Menunggu konfirmasi ${spec.name}…' },
              textAlign: TextAlign.center,
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 22)),
          Text(rupiah(o.amount), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 30, color: rumayshoTeal)),
          const SizedBox(height: 16),
          SectionCard(children: [
            KeyValue('No. pesanan', o.id),
            KeyValue('Kelas', o.title),
            KeyValue('Metode', o.isVa ? 'VA ${o.vaBank}' : spec.name),
            KeyValue('Waktu pesan', formatWib(o.createdAt)),
            if (o.paidAt != null) KeyValue('Waktu bayar', formatWib(o.paidAt)),
            if (spec.kind == Kind.wallet && paid) KeyValue('Sisa saldo ${spec.name}', rupiah(s.walletOf(spec)?.balance)),
          ]),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst),
            child: Text(paid ? 'Mulai belajar' : 'Kembali ke beranda'),
          ),
        ]),
      ),
    );
  }
}
