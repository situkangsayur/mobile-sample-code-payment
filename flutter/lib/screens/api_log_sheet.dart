// Log API (demo): panggilan antara backend Rumaysho dan penyedia, dibaca dari /api/debug/trace.
import 'dart:async';

import 'package:flutter/material.dart';

import '../api/payment_api.dart';
import '../app_state.dart';
import '../providers.dart';
import '../widgets.dart';

void showApiLog(BuildContext context) => showModalBottomSheet(
    context: context, isScrollControlled: true, backgroundColor: Colors.white, showDragHandle: true, builder: (_) => const ApiLogSheet());

class ApiLogSheet extends StatefulWidget {
  const ApiLogSheet({super.key});
  @override
  State<ApiLogSheet> createState() => _ApiLogSheetState();
}

class _ApiLogSheetState extends State<ApiLogSheet> {
  List<TraceEntry> rows = [];
  String? filter;
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    _poll = Timer.periodic(const Duration(milliseconds: 1500), (_) => _load());
  }

  Future<void> _load() async {
    try {
      final t = await AppScope.of(context).api.trace();
      if (mounted) setState(() => rows = t.reversed.toList());
    } catch (_) {}
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final shown = rows.where((t) => filter == null || t.provider == filter).toList();
    return SizedBox(
      height: MediaQuery.of(context).size.height * .7,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Log API', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
          const Text('Panggilan antara backend Rumaysho dan penyedia. ↑ backend → penyedia, ↓ penyedia → backend.',
              style: TextStyle(fontSize: 12, color: Colors.grey)),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(children: [
              FilterChip(label: const Text('Semua'), selected: filter == null, onSelected: (_) => setState(() => filter = null)),
              for (final p in Providers.all)
                Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: FilterChip(label: Text(p.name), selected: filter == p.code, onSelected: (_) => setState(() => filter = p.code)),
                ),
            ]),
          ),
          if (shown.isEmpty) const Text('Belum ada panggilan. Coba hubungkan wallet atau bayar.', style: TextStyle(color: Colors.grey)),
          Expanded(
            child: ListView.separated(
              itemCount: shown.length,
              separatorBuilder: (_, _) => const Divider(height: 1, color: Color(0xFFEEEEEE)),
              itemBuilder: (_, i) {
                final t = shown[i];
                final ok = t.status >= 200 && t.status < 300;
                final out = t.dir == 'out';
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: Row(children: [
                    SizedBox(
                        width: 20,
                        child: Text(out ? '↑' : '↓',
                            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: out ? rumayshoTeal : const Color(0xFF6D4C9F)))),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${t.method} ${t.path.replaceFirst(RegExp(r'^/(mock|snap)/\w+'), '')}',
                            style: const TextStyle(fontSize: 11, fontFamily: 'monospace')),
                        Text('${Providers.byCode(t.provider)?.name ?? t.provider} · ${formatWib(t.at, timeOnly: true)} · ${t.message.isEmpty ? 'HTTP ${t.status}' : t.message}',
                            style: const TextStyle(fontSize: 11, color: Colors.grey)),
                      ]),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      decoration: BoxDecoration(border: Border.all(color: ok ? paidColor : failedColor), borderRadius: BorderRadius.circular(4)),
                      child: Text(t.code.isEmpty ? '${t.status}' : t.code,
                          style: TextStyle(fontSize: 11, fontFamily: 'monospace', color: ok ? paidColor : failedColor)),
                    ),
                  ]),
                );
              },
            ),
          ),
        ]),
      ),
    );
  }
}
