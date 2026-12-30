# Server Apisz Tools: menampilkan index.html dan mengunduh video TikTok publik
import glob, os, tempfile, threading
from urllib.parse import urlparse

from flask import Flask, Response, jsonify, request, send_file
from yt_dlp import YoutubeDL

app = Flask(__name__)
antrian = threading.Semaphore(2)  # maksimal 2 proses bersamaan (server gratis kecil)


def link_tiktok():
    url = request.args.get('url', '').strip()
    u = urlparse(url)
    host = u.hostname or ''
    if u.scheme == 'https' and (host == 'tiktok.com' or host.endswith('.tiktok.com')):
        return url
    return None


def opsi(**tambahan):
    # allowed_extractors: hanya TikTok yang boleh diproses
    return {'quiet': True, 'noplaylist': True, 'socket_timeout': 20,
            'allowed_extractors': ['.*tiktok.*'], **tambahan}


@app.get('/')
def halaman():
    return send_file('index.html')


@app.get('/info')
def info():
    url = link_tiktok()
    if not url:
        return jsonify(error='Link TikTok tidak benar.'), 400
    try:
        with antrian, YoutubeDL(opsi()) as y:
            d = y.extract_info(url, download=False)
        return jsonify(judul=d.get('title') or '', pembuat=d.get('uploader') or 'tiktok')
    except Exception as e:
        app.logger.warning('info gagal: %s', e)
        return jsonify(error='Video tidak bisa diambil (privat, foto, atau diblokir TikTok).'), 502


@app.get('/unduh')
def unduh():
    url = link_tiktok()
    if not url:
        return jsonify(error='Link TikTok tidak benar.'), 400
    try:
        with antrian, tempfile.TemporaryDirectory() as folder:
            pilihan = opsi(outtmpl=os.path.join(folder, 'video.%(ext)s'),
                           format='best[vcodec^=h264]/best', max_filesize=80 * 1024 * 1024)
            with YoutubeDL(pilihan) as y:
                y.download([url])
            with open(glob.glob(os.path.join(folder, 'video.*'))[0], 'rb') as f:
                isi = f.read()
        return Response(isi, mimetype='video/mp4',
                        headers={'Content-Disposition': 'attachment; filename="tiktok.mp4"'})
    except Exception as e:
        app.logger.warning('unduh gagal: %s', e)
        return jsonify(error='Gagal mengunduh video.'), 502


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 8000)))
