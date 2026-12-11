// Halaman Virtual Account: hitung mundur, nomor VA + salin, petunjuk bayar per kanal.
// Status lunas dibaca dari backend, yang menerima notifikasi/payment flag dari bank.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/payment_api.dart';
import '../app_state.dart';
import '../providers.dart';
import '../widgets.dart';
import 'receipt_screen.dart';

class VaScreen extends StatefulWidget {
  const VaScreen({super.key, required this.orderId, required this.initial});
  final String orderId;
  final Order initial;
  @override
  State<VaScreen> createState() => _VaScreenState();
}

class _VaScreenState extends State<VaScreen> {
  late Order o = widget.initial;
  Timer? _tick, _poll;
  Duration remaining = Duration.zero;

  @override
  void initState() {
    super.initState();
    final end = DateTime.tryParse(o.vaExpired ?? '');
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (end != null) setState(() => remaining = end.difference(DateTime.now()).isNegative ? Duration.zero : end.difference(DateTime.now()));
    });
    _poll = Timer.periodic(const Duration(seconds: 2), (_) => _check());
  }

  Future<void> _check() async {
    final s = AppScope.of(context);
    try {
      final n = await s.api.order(widget.orderId);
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

  void _copy(String text, String msg) {
    Clipboard.setData(ClipboardData(text: text));
    toast(context, msg);
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    final spec = Providers.byMethod(o.method);
    final va = o.vaNumber ?? '';
    String two(int n) => n.toString().padLeft(2, '0');
    final cd = '${two(remaining.inHours)}:${two(remaining.inMinutes % 60)}:${two(remaining.inSeconds % 60)}';
    final grouped = RegExp(r'.{1,4}').allMatches(va).map((m) => m.group(0)).join(' ');

    return Scaffold(
      appBar: AppBar(title: const Text('Menunggu Pembayaran')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(
          color: const Color(0xFFFFF4DE),
          elevation: 0,
          margin: EdgeInsets.zero,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Selesaikan pembayaran dalam', style: TextStyle(fontSize: 12, color: Colors.grey)),
              Text(cd, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 22, color: pendingColor)),
              Text('Batas akhir ${formatWib(o.vaExpired)} WIB', style: const TextStyle(fontSize: 12, color: Colors.grey)),
            ]),
          ),
        ),
        const SizedBox(height: 12),
        SectionCard(children: [
          Row(children: [
            ProviderLogo(spec),
            const SizedBox(width: 10),
            Expanded(child: Text('Virtual Account ${o.vaBank}', style: const TextStyle(fontWeight: FontWeight.w600))),
            StatusChip(o.status),
          ]),
          const SizedBox(height: 12),
          const Text('Nomor Virtual Account', style: TextStyle(fontSize: 12, color: Colors.grey)),
          Row(children: [
            Expanded(
                child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(grouped, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, fontFamily: 'monospace')))),
            TextButton.icon(onPressed: () => _copy(va, 'Nomor VA disalin'), icon: const Icon(Icons.copy, size: 18), label: const Text('Salin')),
          ]),
          const SizedBox(height: 6),
          const Text('Total pembayaran', style: TextStyle(fontSize: 12, color: Colors.grey)),
          Row(children: [
            Expanded(child: Text(rupiah(o.amount), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: rumayshoTeal))),
            TextButton.icon(onPressed: () => _copy('${o.amount}', 'Nominal disalin'), icon: const Icon(Icons.copy, size: 18), label: const Text('Salin')),
          ]),
          const Text('Transfer tepat sesuai nominal. Nominal berbeda akan ditolak bank.', style: TextStyle(fontSize: 11, color: Colors.grey)),
        ]),
        const SizedBox(height: 12),
        const Text('Cara pembayaran', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 6),
        for (var i = 0; i < spec.instructions.length; i++)
          Card(
            color: Colors.white,
            elevation: 0,
            child: ExpansionTile(
              initiallyExpanded: i == 0,
              shape: const Border(),
              title: Text(spec.instructions[i].channel, style: const TextStyle(fontWeight: FontWeight.w600)),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
              children: [
                for (var k = 0; k < spec.instructions[i].steps.length; k++)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 3),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      SizedBox(width: 22, child: Text('${k + 1}.', style: const TextStyle(color: Colors.grey))),
                      Expanded(
                          child: Text(spec.instructions[i].steps[k].replaceAll('{va}', va).replaceAll('{amount}', rupiah(o.amount)),
                              style: const TextStyle(fontSize: 13))),
                    ]),
                  ),
              ],
            ),
          ),
        const SizedBox(height: 8),
        OutlinedButton.icon(
          onPressed: () async {
            await s.simulateBankPayment(context, o);
            _check();
          },
          icon: const Icon(Icons.phone_android),
          label: const Text('Simulasi bayar dari m-banking (demo)'),
        ),
        const SizedBox(height: 8),
        const Text('Halaman ini berpindah otomatis setelah pembayaran diterima.',
            textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: Colors.grey)),
      ]),
    );
  }
}
