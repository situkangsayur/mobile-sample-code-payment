// Halaman QRIS: gambar QR dari string EMVCo, nominal, hitung mundur masa berlaku, cara bayar.
// Status lunas dibaca dari backend, yang menerima qr-mpm-notify dari acquirer.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../api/payment_api.dart';
import '../app_state.dart';
import '../providers.dart';
import '../widgets.dart';
import 'receipt_screen.dart';

class QrisScreen extends StatefulWidget {
  const QrisScreen({super.key, required this.orderId, required this.initial});
  final String orderId;
  final Order initial;
  @override
  State<QrisScreen> createState() => _QrisScreenState();
}

class _QrisScreenState extends State<QrisScreen> {
  late Order o = widget.initial;
  Timer? _tick, _poll;
  Duration remaining = Duration.zero;

  @override
  void initState() {
    super.initState();
    final end = DateTime.tryParse(o.qrExpired ?? '');
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (end != null) setState(() => remaining = end.difference(DateTime.now()).isNegative ? Duration.zero : end.difference(DateTime.now()));
    });
    _poll = Timer.periodic(const Duration(seconds: 2), (_) => _check());
  }

  Future<void> _check() async {
    try {
      final n = await AppScope.of(context).api.order(widget.orderId);
      if (!mounted) return;
      setState(() => o = n);
      if (n.status == 'PAID') {
        _poll?.cancel();
        Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => ReceiptScreen(orderId: n.id)));
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _tick?.cancel();
    _poll?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    String two(int n) => n.toString().padLeft(2, '0');
    final steps = [
      'Buka aplikasi bank atau e-wallet yang mendukung QRIS (DANA, OVO, GoPay, ShopeePay, BCA mobile, BRImo, dan lainnya).',
      'Pilih menu Scan / Bayar QRIS, lalu arahkan kamera ke kode di atas. Dari HP yang sama, simpan tangkapan layar lalu pilih "unggah dari galeri".',
      'Pastikan nama merchant ${o.qrMerchant} dan nominal ${rupiah(o.amount)}, lalu masukkan PIN.',
      'Halaman ini berpindah otomatis setelah pembayaran diterima.',
    ];
    return Scaffold(
      appBar: AppBar(title: const Text('Bayar dengan QRIS')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        SectionCard(children: [
          Row(children: [
            const ProviderLogo(Providers.qris, size: 34),
            const SizedBox(width: 8),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(o.qrMerchant ?? '', style: const TextStyle(fontWeight: FontWeight.bold)),
                Text('NMID ${o.qrNmid}', style: const TextStyle(fontSize: 11, color: Colors.grey)),
              ]),
            ),
            StatusChip(o.status),
          ]),
          const SizedBox(height: 12),
          // Koreksi error level M sesuai spesifikasi QRIS
          Center(child: QrImageView(data: o.qrContent ?? '', size: 260, errorCorrectionLevel: QrErrorCorrectLevel.M, backgroundColor: Colors.white)),
          Center(child: Text(rupiah(o.amount), style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 26, color: rumayshoTeal))),
          Center(
              child: Text('Berlaku ${two(remaining.inMinutes)}:${two(remaining.inSeconds % 60)} lagi',
                  style: const TextStyle(color: pendingColor, fontWeight: FontWeight.w600))),
        ]),
        const SizedBox(height: 12),
        SectionCard(title: 'Cara bayar', children: [
          for (var i = 0; i < steps.length; i++)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 22, child: Text('${i + 1}.', style: const TextStyle(color: Colors.grey))),
                Expanded(child: Text(steps[i], style: const TextStyle(fontSize: 13))),
              ]),
            ),
        ]),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () async {
            await s.simulateQrisScan(context, o);
            _check();
          },
          icon: const Icon(Icons.qr_code_scanner),
          label: const Text('Simulasi scan dari aplikasi lain (demo)'),
        ),
      ]),
    );
  }
}
