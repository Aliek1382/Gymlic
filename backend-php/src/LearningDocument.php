<?php
declare(strict_types=1);

namespace Gymlic;

use InvalidArgumentException;

final class LearningDocument
{
    private const CHILDREN = [
        'doc' => ['paragraph','heading','blockquote','bulletList','orderedList','horizontalRule','table','mediaImage','aparatVideo','actionLink'],
        'blockquote' => ['paragraph','heading','bulletList','orderedList','blockquote','horizontalRule'],
        'bulletList' => ['listItem'],
        'orderedList' => ['listItem'],
        'listItem' => ['paragraph','heading','bulletList','orderedList','blockquote','horizontalRule'],
        'table' => ['tableRow'],
        'tableRow' => ['tableCell','tableHeader'],
        'tableCell' => ['paragraph','heading','blockquote','bulletList','orderedList','horizontalRule'],
        'tableHeader' => ['paragraph','heading','blockquote','bulletList','orderedList','horizontalRule'],
        'heading' => ['text','hardBreak'],
        'paragraph' => ['text','hardBreak'],
    ];

    public static function text(mixed $value, int $max): string
    {
        if (!is_string($value) || mb_strlen($value) > $max) {
            throw new InvalidArgumentException("متن باید حداکثر {$max} نویسه باشد.");
        }
        return $value;
    }

    public static function url(mixed $value, bool $internal = true): string
    {
        $url = trim(self::text($value, 1000));
        if ($url === '' || preg_match('/[\x00-\x20\x7f\\\\]/', $url)) {
            throw new InvalidArgumentException('نشانی لینک معتبر نیست.');
        }
        if ($internal && preg_match('~^/(?!/)~', $url)) {
            return $url;
        }
        $parts = parse_url($url);
        if (!is_array($parts) || strtolower($parts['scheme'] ?? '') !== 'https'
            || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])) {
            throw new InvalidArgumentException('لینک بیرونی باید با https:// شروع شود.');
        }
        return $url;
    }

    public static function aparat(mixed $input): string
    {
        $url = self::url($input, false);
        if (!preg_match('~^https://(?:www\.)?aparat\.com/v/([A-Za-z0-9]{3,30})/?(?:[?#].*)?$~iD', $url, $match)) {
            throw new InvalidArgumentException('لینک صفحهٔ ویدئو در آپارات معتبر نیست.');
        }
        return 'https://www.aparat.com/v/' . $match[1];
    }

    public static function imageId(mixed $id): string
    {
        if (!is_string($id) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D', $id)) {
            throw new InvalidArgumentException('تصویر معتبر نیست.');
        }
        return $id;
    }

    public static function clean(mixed $doc): array
    {
        if (!is_array($doc) || ($doc['type'] ?? null) !== 'doc' || strlen(json_encode($doc) ?: '') > 180000) {
            throw new InvalidArgumentException('ساختار یا حجم متن آموزش معتبر نیست.');
        }
        $count = 0;
        return self::node($doc, 0, $count);
    }

    private static function node(array $node, int $depth, int &$count): array
    {
        $type = $node['type'] ?? null;
        if (++$count > 1500 || $depth > 12 || !is_string($type)) {
            throw new InvalidArgumentException('تعداد بخش‌ها یا عمق ساختار متن بیش از حد مجاز است.');
        }
        $attrs = $node['attrs'] ?? [];
        if (!is_array($attrs)) {
            throw new InvalidArgumentException('تنظیمات بخش متن معتبر نیست.');
        }
        $out = ['type' => $type];
        switch ($type) {
            case 'heading':
                $level = $attrs['level'] ?? 2;
                if (!in_array($level, [2, 3, 4], true)) {
                    throw new InvalidArgumentException('سطح تیتر معتبر نیست.');
                }
                $out['attrs'] = ['level' => $level];
                break;
            case 'orderedList':
                $start = $attrs['start'] ?? 1;
                $out['attrs'] = ['start' => is_int($start) && $start >= 1 && $start <= 999 ? $start : 1];
                break;
            case 'tableCell':
            case 'tableHeader':
                $out['attrs'] = [];
                foreach (['colspan', 'rowspan'] as $name) {
                    $span = $attrs[$name] ?? 1;
                    if (!is_int($span) || $span < 1 || $span > 20) {
                        throw new InvalidArgumentException('اندازهٔ خانهٔ جدول معتبر نیست.');
                    }
                    $out['attrs'][$name] = $span;
                }
                break;
            case 'text':
                $out['text'] = self::text($node['text'] ?? null, 30000);
                $marks = $node['marks'] ?? [];
                if (!is_array($marks) || count($marks) > 8) {
                    throw new InvalidArgumentException('قالب متن معتبر نیست.');
                }
                foreach ($marks as $mark) {
                    $markType = $mark['type'] ?? null;
                    if ($markType === 'link') {
                        $out['marks'][] = ['type' => 'link', 'attrs' => ['href' => self::url($mark['attrs']['href'] ?? null)]];
                    } elseif (in_array($markType, ['bold','italic','underline','strike','code'], true)) {
                        $out['marks'][] = ['type' => $markType];
                    } else {
                        throw new InvalidArgumentException('قالب متن پشتیبانی نمی‌شود.');
                    }
                }
                return $out;
            case 'mediaImage':
                return $out + ['attrs' => [
                    'id' => self::imageId($attrs['id'] ?? null),
                    'alt' => trim(self::text($attrs['alt'] ?? '', 250)),
                    'caption' => self::text($attrs['caption'] ?? '', 500),
                ]];
            case 'aparatVideo':
                return $out + ['attrs' => ['url' => self::aparat($attrs['url'] ?? null),
                    'title' => self::text($attrs['title'] ?? '', 150)]];
            case 'actionLink':
                $label = trim(self::text($attrs['label'] ?? '', 100));
                if ($label === '') {
                    throw new InvalidArgumentException('متن دکمه را وارد کنید.');
                }
                return $out + ['attrs' => ['label' => $label, 'url' => self::url($attrs['url'] ?? null)]];
            case 'hardBreak':
            case 'horizontalRule':
                return $out;
        }

        $allowed = self::CHILDREN[$type] ?? null;
        $children = $node['content'] ?? [];
        if ($allowed === null || !is_array($children) || !array_is_list($children)) {
            throw new InvalidArgumentException('بخش متن پشتیبانی نمی‌شود.');
        }
        if ($children === [] && $type !== 'paragraph' && $type !== 'heading') {
            throw new InvalidArgumentException('یک بخش خالی در ساختار متن وجود دارد.');
        }
        if ($type === 'listItem' && ($children[0]['type'] ?? null) !== 'paragraph') {
            throw new InvalidArgumentException('ساختار فهرست معتبر نیست.');
        }
        foreach ($children as $child) {
            if (!is_array($child) || !in_array($child['type'] ?? null, $allowed, true)) {
                throw new InvalidArgumentException('ترتیب بخش‌های متن معتبر نیست.');
            }
            $out['content'][] = self::node($child, $depth + 1, $count);
        }
        return $out;
    }

    public static function imageIds(array $doc, ?string $cover): array
    {
        $ids = $cover === null ? [] : [$cover];
        foreach ($doc['content'] as $block) {
            if ($block['type'] === 'mediaImage') {
                $ids[] = $block['attrs']['id'];
            }
        }
        return array_values(array_unique($ids));
    }

    public static function hasContent(array $node): bool
    {
        if (in_array($node['type'], ['mediaImage','aparatVideo','actionLink'], true)
            || trim($node['text'] ?? '') !== '') {
            return true;
        }
        foreach ($node['content'] ?? [] as $child) {
            if (self::hasContent($child)) {
                return true;
            }
        }
        return false;
    }
}
