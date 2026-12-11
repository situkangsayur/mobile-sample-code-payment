// Komponen kecil yang dipakai bersama oleh semua layar.
import 'package:flutter/material.dart';

import 'providers.dart';

const rumayshoTeal = Color(0xFF0F6E63);
const bg = Color(0xFFF4F6F6);
const paidColor = Color(0xFF1B9E4B);
const pendingColor = Color(0xFFB7791F);
const failedColor = Color(0xFFC62828);
const courseColors = [Color(0xFF0F6E63), Color(0xFF6D4C9F), Color(0xFFB45F06), Color(0xFF1565C0)];

class ProviderLogo extends StatelessWidget {
  const ProviderLogo(this.spec, {super.key, this.size = 42});
  final ProviderSpec spec;
  final double size;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: spec.color, borderRadius: BorderRadius.circular(size / 4)),
        child: Text(spec.name.replaceAll(RegExp(r'[^A-Za-z]'), '').substring(0, 3).toUpperCase(),
            style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: size / 3.3)),
      );
}

class SectionCard extends StatelessWidget {
  const SectionCard({super.key, this.title, required this.children});
  final String? title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Card(
        color: Colors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) ...[Text(title!, style: const TextStyle(fontWeight: FontWeight.bold)), const SizedBox(height: 10)],
            ...children,
          ]),
        ),
      );
}

class KeyValue extends StatelessWidget {
  const KeyValue(this.k, this.v, {super.key, this.bold = false});
  final String k, v;
  final bool bold;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(k, style: const TextStyle(color: Colors.grey))),
          Expanded(
              flex: 2,
              child: Text(v, textAlign: TextAlign.end, style: TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal))),
        ]),
      );
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.status, {super.key});
  final String status;
  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (status) {
      'PAID' => ('Berhasil', paidColor),
      'FAILED' => ('Gagal', failedColor),
      _ => ('Menunggu', pendingColor),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: color.withValues(alpha: .12), borderRadius: BorderRadius.circular(6)),
      child: Text(label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w600)),
    );
  }
}
