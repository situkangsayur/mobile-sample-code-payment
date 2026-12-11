// Akun: wallet tertaut (lepas/hubungkan) dan ringkasan integrasi tiap penyedia.
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/payment_api.dart';
import '../app_state.dart';
import '../providers.dart';
import '../widgets.dart';
import 'api_log_sheet.dart';

class AccountTab extends StatelessWidget {
  const AccountTab({super.key});
  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context);
    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        const Text('Akun', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 22)),
        const SizedBox(height: 12),
        SectionCard(children: [
          Row(children: [
            const CircleAvatar(radius: 24, backgroundColor: rumayshoTeal, child: Text('A', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold))),
            const SizedBox(width: 12),
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(s.customerName, style: const TextStyle(fontWeight: FontWeight.bold)),
              const Text('Santri Rumaysho Academy', style: TextStyle(fontSize: 12, color: Colors.grey)),
            ]),
          ]),
        ]),
        const SizedBox(height: 12),
        SectionCard(title: 'Akun tertaut', children: [
          for (final p in Providers.wallets)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(children: [
                ProviderLogo(p),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(p.name, style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text(s.walletOf(p)?.linked == true ? '${s.walletOf(p)!.phone} · ${rupiah(s.walletOf(p)!.balance)}' : 'Belum terhubung',
                        style: const TextStyle(fontSize: 12, color: Colors.grey)),
                  ]),
                ),
                s.walletOf(p)?.linked == true
                    ? OutlinedButton(onPressed: () => s.unlink(context, p), child: const Text('Lepas'))
                    : FilledButton(style: FilledButton.styleFrom(backgroundColor: p.color), onPressed: () => s.link(context, p), child: const Text('Hubungkan')),
              ]),
            ),
        ]),
        const SizedBox(height: 12),
        const Text('Tentang integrasi', style: TextStyle(fontWeight: FontWeight.bold)),
        const SizedBox(height: 6),
        for (final p in Providers.all) _IntegrationCard(p),
        const SizedBox(height: 8),
        OutlinedButton.icon(onPressed: () => showApiLog(context), icon: const Icon(Icons.code), label: const Text('Log API (demo)')),
      ]),
    );
  }
}

class _IntegrationCard extends StatelessWidget {
  const _IntegrationCard(this.p);
  final ProviderSpec p;
  @override
  Widget build(BuildContext context) => Card(
        color: Colors.white,
        elevation: 0,
        child: ExpansionTile(
          shape: const Border(),
          leading: ProviderLogo(p),
          title: Text(p.label, style: const TextStyle(fontWeight: FontWeight.w600)),
          subtitle: Text(p.integration, style: const TextStyle(fontSize: 12, color: Colors.grey)),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
          expandedCrossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var i = 0; i < p.flowNotes.length; i++)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: 20, child: Text('${i + 1}.', style: const TextStyle(color: Colors.grey))),
                  Expanded(child: Text(p.flowNotes[i], style: const TextStyle(fontSize: 13))),
                ]),
              ),
            const SizedBox(height: 8),
            const Text('Endpoint', style: TextStyle(fontSize: 12, color: Colors.grey)),
            for (final e in p.endpoints)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(e.label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                  Text(e.path, style: const TextStyle(fontSize: 11, fontFamily: 'monospace', color: Color(0xFF37474F))),
                ]),
              ),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [
              OutlinedButton(onPressed: () => launchUrl(Uri.parse(p.docsUrl), mode: LaunchMode.externalApplication), child: const Text('Dokumentasi')),
              OutlinedButton(onPressed: () => launchUrl(Uri.parse(p.registerUrl), mode: LaunchMode.externalApplication), child: const Text('Registrasi')),
            ]),
          ],
        ),
      );
}
