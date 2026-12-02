"""Package a searchable snapshot of Radio Browser's working HTTPS streams."""

import json
from pathlib import Path
import sys
from urllib.request import Request, urlopen
from urllib.parse import urlsplit


URL = ('https://de1.api.radio-browser.info/json/stations?hidebroken=true'
       '&order=clickcount&reverse=true&limit=100000')
CODECS = {'MP3', 'AAC', 'AAC+', 'OGG', 'OPUS', 'VORBIS', 'FLAC', 'MP4', 'MPEG', 'WAV'}


def build(output, cache):
    if cache.is_file():
        stations = json.loads(cache.read_text(encoding='utf-8'))
    else:
        with urlopen(Request(URL, headers={'User-Agent': 'CLD-OS-Internet-Radio/1.2.0'}), timeout=60) as stream:
            stations = json.load(stream)
    known = set()
    entries = []
    for station in stations:
        url = station.get('url_resolved', '').strip()
        hls = bool(station.get('hls'))
        name = station.get('name', '').strip()
        codec = station.get('codec', '').upper()
        try:
            address = urlsplit(url)
            if (not station.get('lastcheckok') or not name or not url or url in known or len(url) > 2048
                    or address.scheme != 'https' or not address.hostname or address.username is not None
                    or (not hls and codec not in CODECS)):
                continue
        except ValueError:
            continue
        known.add(url)
        entries.append({'name': name[:150], 'url': url, 'code': station.get('countrycode', '')[:2].upper(),
                        'country': station.get('country', '')[:80], 'format': 'HLS' if hls else codec,
                        **({'hls': True} if hls else {})})
    if len(entries) < 5000:
        raise ValueError('Radio Browser returned an incomplete catalog')
    output.write_text(json.dumps(entries, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Packaged {len(entries)} public HTTPS radio streams.')


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]))
